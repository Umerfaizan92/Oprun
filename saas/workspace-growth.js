// Growth > Growth Hub: business profile, content plans, 30-day calendar with approval, and post reuse. DOM built with textContent only.
(()=>{
  const {el,api,onView,note,currentWorkspace,recordLink}=window.SuperProUI;
  const $=s=>document.querySelector(s);
  const APPROVERS=['owner','admin','super_admin'];
  const STATUS={draft:['Draft','warn'],approved:['Approved · not posted','warn'],publishing:['Sending','neutral'],published:['Posted','ok'],due:['Ready to post','warn'],failed:['Failed','bad'],uncertain:['Check delivery','warn'],skipped:['Skipped','neutral']};
  const PLATFORMS=[['facebook','Facebook'],['instagram','Instagram'],['x','X'],['youtube','YouTube'],['tiktok','TikTok'],['snapchat','Snapchat'],['whatsapp','WhatsApp']];
  const TYPE={text:'Text',image:'Image',carousel:'Carousel',reel:'Reel',color_bg:'Colour background'};
  let O=null,items=[];
  let calendarRequest=0,activityRequest=0;
  const growthDialogs=new Set();
  let growthGeneration=0;

  function guardAction(handler){
    const current=currentWorkspace();
    const generation=growthGeneration;

    const valid=()=>current()&&
      generation===growthGeneration&&
      !$('#growth-view').hidden;

    return async function(...args){
      if(!valid()){
        args[0]?.preventDefault?.();
        return;
      }
      return handler.call(this,valid,...args);
    };
  }
  const badge=(t,tone)=>el('span',{'data-i18n':t===STATUS.approved[0]?'fe05.approved-post':null,class:`pay-badge pay-${tone}`,text:t});
  const canApprove=()=>window.GDS_SESSION?.access?.mode==='custom'?window.SuperProCan('growth','approve'):APPROVERS.includes(window.SuperProUI.role());
  const growthTabs=()=>[...document.querySelectorAll('#growth-view [data-gr-tab]')];

  function configureTabs(){
    for(const b of growthTabs()){
      const name=b.dataset.grTab;
      const panel=document.querySelector(
        `#growth-view [data-gr-pane="${name}"]`
      );
      const selected=b.classList.contains('active');
      b.id=`gr-tab-${name}`;
      b.setAttribute('aria-controls',panel.id);
      b.setAttribute('aria-selected',String(selected));
      b.tabIndex=selected?0:-1;
      panel.setAttribute('role','tabpanel');
      panel.setAttribute('aria-labelledby',b.id);
    }
  }

  const tab=name=>{
    for(const b of growthTabs()){
      const on=b.dataset.grTab===name;
      b.classList.toggle('active',on);
      b.setAttribute('aria-selected',String(on));
      b.tabIndex=on?0:-1;
    }
    document.querySelectorAll('#growth-view [data-gr-pane]')
      .forEach(p=>p.hidden=p.dataset.grPane!==name);
    if(name==='calendar')loadCalendar();
    if(name==='activity')loadActivity();
  };

  document.addEventListener('keydown',e=>{
    const b=e.target.closest('#growth-view [data-gr-tab]');
    if(!b)return;
    const tabs=growthTabs(),i=tabs.indexOf(b);
    let next;
    if(e.key==='ArrowRight')next=(i+1)%tabs.length;
    else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;
    else if(e.key==='Home')next=0;
    else if(e.key==='End')next=tabs.length-1;
    else return;
    e.preventDefault();
    tab(tabs[next].dataset.grTab);
    tabs[next].focus();
  });
  document.addEventListener('click',e=>{const b=e.target.closest('[data-gr-tab]');if(b)tab(b.dataset.grTab)});
  const copy=async text=>{try{await navigator.clipboard.writeText(text);note('Copied.')}catch{note('Copy is blocked here. Select the text and copy it.',true)}};
  const field=(label,name,attrs={})=>el('label',{},el('span',{text:label}),el('input',{name,autocomplete:'off',...attrs}));
  const area=(label,name,value,cls='')=>{const t=el('textarea',{name,maxlength:'1500'});t.value=value||'';return el('label',{class:cls},el('span',{text:label}),t)};

  function renderContent(c){
    const kids=[el('p',{class:'muted',text:c.summary||''})];
    for(const s of c.sections||[])kids.push(el('h4',{text:s.title}),el('ul',{},...(s.items||[]).map(t=>el('li',{text:t}))));
    return el('div',{},...kids);
  }
  function planCard(k){
    const p=O.plans[k.kind],extra=k.kind==='competitor_study'?el('textarea',{placeholder:'Paste the text of 3 to 5 top posts from similar pages here (optional). Oprun cannot browse other pages for you.',maxlength:'12000'}):null;
    const run=el('button',{class:'secondary-button compact',type:'button',text:p?'Create again':'Create'}); // MB-23: card actions are secondary; one gold action per screen
    run.onclick=guardAction(async valid=>{run.disabled=true;run.textContent='Working…';try{await api('/api/saas/growth/generate',{method:'POST',body:JSON.stringify({kind:k.kind,samples:extra?.value||''})});if(valid())await load()}catch(e){if(valid())note(e.message,true)}finally{if(valid()){run.disabled=false;run.textContent=p?'Create again':'Create'}}});
    const all=p?p.content.sections.map(s=>s.title+'\n'+s.items.join('\n')).join('\n\n'):'';
    return el('article',{class:'panel gr-plan'},el('h3',{text:k.title}),...(p?[badge(p.source==='ai'?'Written by AI':'Starter template',p.source==='ai'?'ok':'neutral'),renderContent(p.content)]:[el('p',{class:'muted',text:'Not created yet.'})]),...(extra?[extra]:[]),el('div',{class:'gr-actions'},run,...(p?[el('button',{class:'secondary-button compact',type:'button',text:'Copy',onclick:()=>copy(p.content.summary+'\n\n'+all)})]:[])));
  }
  function renderChannels(){
    const connections = recordLink('integrations', null, 'Manage connections');
    if (connections) connections.dataset.i18n = 'fe05.manage-connections';
    $('#gr-channels').replaceChildren(...O.channels.map(c=>badge(`${c.label}: ${c.connected?'connected':'not connected'}${c.connected&&!c.auto_publish?' (copy and post)':''}`,c.connected?'ok':'neutral')),...(connections ? [connections] : []));
  }
  function renderPlan(){
    const noProfile=!O.profile.niche&&!O.profile.product;
    $('#gr-plan').replaceChildren(
      ...(noProfile?[el('p',{class:'panel gr-note',text:'Start with the About you tab: what you sell and who it is for. Then create each plan here.'})]:[]),
      el('div',{class:'gr-grid'},...O.kinds.map(planCard)));
  }
  function renderAbout(){
    const p=O.profile,f=el('form',{class:'panel gr-form'});
    const plats=el('div',{class:'gr-checks gr-wide'},...PLATFORMS.map(([id,l])=>el('label',{},el('input',{type:'checkbox',name:'plat',value:id,checked:p.platforms.includes(id)?true:null}),el('span',{text:l}))));
    const hours=n=>{const s=el('select',{name:n});for(let h=0;h<24;h++)s.append(el('option',{value:String(h),text:`${h%12||12}${h<12?'am':'pm'}`,selected:(n==='from_hour'?p.from_hour:p.to_hour)===h?true:null}));return s};
    f.append(field('What kind of business is it?','niche',{value:p.niche,required:true,maxlength:'200'}),field('Who is it for?','audience',{value:p.audience,maxlength:'300'}),field('What do you sell?','product',{value:p.product,maxlength:'300'}),field('Your voice','voice',{value:p.voice,maxlength:'300',placeholder:'Friendly, simple words, short sentences'}),
      area('Your story, in a few lines','story',p.story,'gr-wide'),field('Similar pages to learn from (up to 5, separated by commas)','competitors',{value:p.competitors.join(', '),maxlength:'900'}),
      el('div',{class:'gr-wide'},el('b',{text:'Where do you post?'}),plats),
      el('label',{},el('span',{text:'Posts per day (1 to 16)'}),el('input',{name:'per_day',type:'number',min:'1',max:'16',value:String(p.posts_per_day)})),el('label',{},el('span',{text:'First post'}),hours('from_hour')),el('label',{},el('span',{text:'Last post'}),hours('to_hour')),
      el('p',{class:'gr-note gr-wide',text:'Posting every hour from 6am to 9pm is possible, but most pages get better reach with 2 to 4 good posts a day. Start lower and raise it once your insights support it.'}),
      el('div',{class:'gr-actions gr-wide'},el('button',{class:'primary-button compact',type:'submit',text:'Save'})));
    f.onsubmit=guardAction(async(valid,e)=>{e.preventDefault();const x=f.elements,b=f.querySelector('button[type=submit]');b.disabled=true;
      try{await api('/api/saas/growth/profile',{method:'PUT',body:JSON.stringify({niche:x.niche.value,audience:x.audience.value,product:x.product.value,voice:x.voice.value,story:x.story.value,competitors:x.competitors.value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,5),platforms:[...f.querySelectorAll('input[name=plat]:checked')].map(i=>i.value),posts_per_day:Number(x.per_day.value),from_hour:Number(x.from_hour.value),to_hour:Number(x.to_hour.value)})});if(valid()){note('Saved.');await load()}}catch(err){if(valid())note(err.message,true)}finally{if(valid())b.disabled=false}});
    $('#gr-about').replaceChildren(f);
  }
  async function loadCalendar(){
    const request=++calendarRequest,current=currentWorkspace();
    const valid=()=>current()&&request===calendarRequest;
    const host=$('#gr-calendar');
    host.setAttribute('aria-busy','true');
    try{
      const d=await api('/api/saas/growth/calendar?limit=600');
      if(!valid())return;
      items=d.items;
      renderCalendar();
    }catch(e){
      if(valid())note(e.message,true);
    }finally{
      if(valid())host.removeAttribute('aria-busy');
    }
  }
  function renderCalendar(){
    const start=el('input',{type:'date',name:'start',value:new Date(Date.now()+864e5).toISOString().slice(0,10)}),days=el('input',{type:'number',min:'1',max:'30',value:'30',name:'days'});
    const gen=el('button',{class:'primary-button compact',type:'button',text:items.length?'Rebuild drafts':'Create calendar'});
    gen.onclick=guardAction(async valid=>{gen.disabled=true;gen.textContent='Working…';try{const r=await api('/api/saas/growth/calendar/generate',{method:'POST',body:JSON.stringify({days:Number(days.value)||30,start_date:start.value,tz_offset_min:new Date().getTimezoneOffset()})});if(valid()){note(`${r.created} posts planned.`);await loadCalendar()}}catch(e){if(valid())note(e.message,true)}finally{if(valid()){gen.disabled=false;gen.textContent=items.length?'Rebuild drafts':'Create calendar'}}});
    const drafts=items.filter(i=>i.status==='draft').length;
    const approve=el('button',{class:'secondary-button compact',type:'button',text:`Approve all ${drafts} drafts`,disabled:!drafts||!canApprove()?true:null,title:canApprove()?'':'Only an owner or admin can approve posts.'});
    approve.onclick=guardAction(async valid=>{if(!canApprove()||!confirm(`Approve ${drafts} posts? Eligible posts may be published at their scheduled time.`)||!valid())return;approve.disabled=true;try{const r=await api('/api/saas/growth/calendar/approve',{method:'POST',body:JSON.stringify({all_drafts:true})});if(valid()){note(`${r.approved} posts approved.`);await loadCalendar()}}catch(e){if(valid())note(e.message,true)}finally{if(valid())approve.disabled=false}});
    const byDay=new Map();for(const i of items){const k=new Date(i.scheduled_at).toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'short'});(byDay.get(k)||byDay.set(k,[]).get(k)).push(i)}
    const list=[];
    for(const [day,rows] of byDay){list.push(el('div',{class:'gr-day',text:day}));for(const i of rows)list.push(itemCard(i))}
    $('#gr-calendar').replaceChildren(
      el('div',{class:'panel gr-form'},el('label',{},el('span',{text:'Start date'}),start),el('label',{},el('span',{text:'Days'}),days),el('div',{class:'gr-actions'},gen,approve)),
      el('p',{class:'gr-note',text:'Approved posts may be published automatically when the selected channel supports the format and publishing permissions are valid. Facebook Pages support eligible photo and video attachments. X supports text posts. Other formats may require manual publication. Posts marked Check delivery must be reviewed before any further publication.'}),
      ...(list.length?list:[el('p',{class:'muted',text:'No posts yet. Create your calendar above.'})]));
  }
  function itemCard(i){
    const [st,tone]=STATUS[i.status]||[i.status,'neutral'],time=new Date(i.scheduled_at).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
    const acts=[];
    if(!['published','publishing','uncertain'].includes(i.status)){
      acts.push(el('button',{class:'secondary-button compact',type:'button',text:'Edit',onclick:guardAction(()=>edit(i))}));
      if(i.status!=='skipped')acts.push(el('button',{class:'secondary-button compact',type:'button',text:'Skip',onclick:guardAction(valid=>patch(i,{action:'skip'},valid))}));else acts.push(el('button',{class:'secondary-button compact',type:'button',text:'Restore',onclick:guardAction(valid=>patch(i,{action:'restore'},valid))}));
    }
    acts.push(el('button',{class:'secondary-button compact',type:'button',text:'Copy',onclick:()=>copy(i.hook+(i.body?'\n\n'+i.body:''))}));
    if(canApprove()&&['approved','failed','due'].includes(i.status)&&i.auto_publish)acts.push(el('button',{class:'primary-button compact',type:'button',text:'Post now',onclick:guardAction(async valid=>{if(!canApprove())return;try{const r=await api(`/api/saas/growth/calendar/${i.id}/publish`,{method:'POST',body:'{}'});if(valid()){note(r.status==='published'?'Posted.':r.status==='due'?'Ready for manual publication.':r.status==='uncertain'?'Check delivery before retrying.':'Publication status updated.');await loadCalendar()}}catch(e){if(valid()){note(e.message,true);await loadCalendar()}}})}));
    if(canApprove()&&i.status==='draft')acts.push(el('button',{class:'primary-button compact',type:'button',text:'Approve',onclick:guardAction(async valid=>{if(!canApprove())return;try{await api('/api/saas/growth/calendar/approve',{method:'POST',body:JSON.stringify({ids:[i.id]})});if(valid())await loadCalendar()}catch(e){if(valid())note(e.message,true)}})}));
    return el('article',{class:'row-card gr-item'},el('header',{},el('b',{text:i.hook}),el('div',{class:'gr-meta'},badge(st,tone),badge(i.pillar,'neutral'))),
      ...(i.body?[el('p',{text:i.body})]:[]),...((i.media||[]).length?[el('div',{class:'gr-media'},...i.media.slice(0,4).map(m=>m.kind==='video'?el('span',{class:'gr-media-video',text:'Video'}):el('img',{src:`/api/saas/media/${encodeURIComponent(m.id)}/file`,alt:'',loading:'lazy'})),...(i.media.length>4?[el('span',{class:'gr-media-more',text:`+${i.media.length-4}`})]:[]))]:[]),el('div',{class:'muted',text:`${time} · ${PLATFORMS.find(p=>p[0]===i.platform)?.[1]||i.platform} · ${TYPE[i.post_type]||i.post_type}${i.error?' · '+i.error:''}`}),el('div',{class:'gr-actions'},...acts));
  }
  async function patch(i,body,valid){if(!valid())return false;try{await api(`/api/saas/growth/calendar/${i.id}`,{method:'PATCH',body:JSON.stringify(body)});if(valid())await loadCalendar();return true}catch(e){if(valid())note(e.message,true);return false}}
  function edit(i){
    const picker=window.OprunMediaPicker?.create({selected:i.media||[],hint:'Up to 10. Facebook Pages get them posted automatically; other platforms show them ready to post.'});
    const f=el('form',{method:'dialog',class:'cust-form'},el('h2',{text:'Edit post'}),field('First line','hook',{value:i.hook,required:true,maxlength:'300'}),area('Post text','body',i.body),...(picker?[picker.element]:[]),
      el('p',{class:'muted',text:'Editing an approved post sends it back to draft so you can approve it again.'}),
      el('div',{class:'gr-actions'},el('button',{class:'primary-button compact',value:'save',text:'Save'}),el('button',{class:'secondary-button compact',type:'button',text:'Cancel',onclick:ev=>ev.target.closest('dialog').close()})));
    const current=currentWorkspace();
    const generation=growthGeneration;
    const valid=()=>current()&&generation===growthGeneration&&!$('#growth-view').hidden;
    const d=el('dialog',{class:'modal'},f);
    growthDialogs.add(d);
    document.body.append(d);
    d.addEventListener('close',()=>{
      growthDialogs.delete(d);
      d.remove();
    });
    f.addEventListener('submit',async e=>{if(e.submitter?.value!=='save')return;e.preventDefault();if(!valid()){d.close();return}const body={hook:f.elements.hook.value,body:f.elements.body.value};if(picker){const ids=picker.value(),was=(i.media||[]).map(m=>m.id);if(ids.join()!==was.join())body.media_ids=ids}if(await patch(i,body,valid)&&d.open)d.close()});
    d.showModal();
  }
  function renderReuse(){
    const t=el('textarea',{maxlength:'3000',placeholder:'Paste a post that did well. You will get a carousel, a reel script and a story sequence.'}),out=el('div',{});
    const b=el('button',{class:'primary-button compact',type:'button',text:'Make 3 new pieces'});
    b.onclick=guardAction(async valid=>{b.disabled=true;try{const r=await api('/api/saas/growth/repurpose',{method:'POST',body:JSON.stringify({text:t.value})});if(!valid())return;out.replaceChildren(renderContent(r.content),el('div',{class:'gr-actions'},el('button',{class:'secondary-button compact',type:'button',text:'Copy',onclick:()=>copy(r.content.sections.map(s=>s.title+'\n'+s.items.join('\n')).join('\n\n'))})))}catch(e){if(valid())note(e.message,true)}finally{if(valid())b.disabled=false}});
    $('#gr-reuse').replaceChildren(el('article',{class:'panel gr-plan'},el('h3',{text:'Create once, post everywhere'}),t,el('div',{class:'gr-actions'},b),out));
  }

  async function loadActivity(){
    const request=++activityRequest,current=currentWorkspace();
    const valid=()=>current()&&request===activityRequest;
    const host=$('#gr-activity');let d;
    try{
      d=await api('/api/saas/activity?limit=150');
    }catch(e){
      if(valid())host.replaceChildren(el('p',{class:'panel gr-note',text:e.message}));
      return;
    }
    if(!valid())return;
    const when=iso=>new Date(iso).toLocaleString('en-AU',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
    const cards=d.summary.map(s=>el('article',{class:'panel gr-plan'},el('h3',{text:s.label}),badge(s.connected?'Connected':'Not connected',s.connected?'ok':'neutral'),el('p',{class:'muted',text:s.account||''}),el('p',{text:`${s.events_30d} actions, ${s.published_30d} posted, ${s.failed_30d} failed in 30 days`}),el('p',{class:'muted',text:s.last_activity?'Last: '+when(s.last_activity):'No activity yet'})));
    const rows=d.events.map(e=>el('tr',{},el('td',{text:when(e.at)}),el('td',{text:e.who}),el('td',{text:e.platform_label||'Workspace'}),el('td',{text:e.action+(e.detail.error?': '+e.detail.error:e.detail.count?` (${e.detail.count})`:'')})));
    const kids=[el('p',{class:'gr-note',text:'Every connection, post, message and change on your connected platforms is recorded here against your business. Only you and the people you allow below can see this.'}),el('div',{class:'gr-grid'},...(cards.length?cards:[el('p',{class:'muted',text:'No platforms connected yet.'})])),
      el('div',{class:'panel gr-scroll'},rows.length?el('table',{class:'gr-table'},el('thead',{},el('tr',{},...['When','Who','Platform','What happened'].map(t=>el('th',{text:t})))),el('tbody',{},...rows)):el('p',{class:'muted',text:'Nothing recorded yet.'}))];
    if(d.can_manage){
      let a;try{a=await api('/api/saas/activity/access')}catch{a={people:[]}}
      if(!valid())return;
      kids.push(el('article',{class:'panel gr-plan'},el('h3',{text:'Who else can see this'}),...(a.people.length?a.people.map(p=>el('label',{class:'fin-check'},el('input',{type:'checkbox',checked:p.allowed?true:null,onchange:guardAction(async(valid,ev)=>{try{await api('/api/saas/activity/access',{method:'PUT',body:JSON.stringify({user_id:p.id,allowed:ev.target.checked})});if(valid())note(ev.target.checked?'Access allowed.':'Access removed.')}catch(err){if(valid()){ev.target.checked=!ev.target.checked;note(err.message,true)}}})}),el('span',{text:`${p.full_name||p.email} (${p.role})`}))):[el('p',{class:'muted',text:'No other team members yet.'})])));
    }
    if(valid())host.replaceChildren(...kids);
  }
  let overviewRequest = 0;
  async function load(){
    const request = ++overviewRequest;
    const current = currentWorkspace();
    const host = $('#gr-channels');
    host.setAttribute('aria-busy', 'true');
    try {
      const overview = await api('/api/saas/growth/overview');
      if (!current() || request !== overviewRequest) return;
      O = overview;
      renderChannels();renderPlan();renderAbout();renderReuse();
      if(!$('#gr-calendar').hidden)loadCalendar();
      if(!$('#gr-activity').hidden)loadActivity();
    } catch {
      if (!current() || request !== overviewRequest) return;
      host.replaceChildren(el('p', { role:'status', 'data-i18n': 'fe05.plan-error', text:'The content plan could not be loaded.' }),
        el('button', { type:'button', class:'secondary-button compact', 'data-i18n': 'fe05.retry-action', text:'Try again', onclick:load }));
    } finally {
      if (current() && request === overviewRequest) host.removeAttribute('aria-busy');
    }
  }
  function invalidateGrowth(){
    growthGeneration++;
    overviewRequest++;
    calendarRequest++;
    activityRequest++;
    O=null;
    items=[];
    for(const d of growthDialogs){
      if(d.open)d.close();
      d.remove();
    }
    growthDialogs.clear();
    for(const id of [
      'gr-channels','gr-plan','gr-about',
      'gr-calendar','gr-reuse','gr-activity'
    ]){
      const host=document.getElementById(id);
      if(host){
        host.removeAttribute('aria-busy');
        host.replaceChildren();
      }
    }
  }

  window.addEventListener(
    'superpro:context-invalidated',invalidateGrowth
  );
  window.addEventListener(
    'superpro:access-changed',invalidateGrowth
  );

  onView('growth',{
    enter:()=>{
      configureTabs();
      load();
    },
    leave:invalidateGrowth
  });
})();

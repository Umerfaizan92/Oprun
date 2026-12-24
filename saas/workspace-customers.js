// Customers: one record per customer with their jobs, before/after photos, and a reason when a photo is not available.
(()=>{
  const {el,api,onView,role,when,note,currentWorkspace,recordParameter,recordLink}=window.SuperProUI;
  const $=s=>document.querySelector(s);
  const SENIOR=['owner','admin','manager','super_admin','director'];
  const STATUS={lead:'Future',current:'Current',past:'Past'};
  let list=[],selected='',reasons={}, listRequest=0, detailRequest=0, mediaRequest=0, selectorRequest=0;

  const statusLabel=value=>STATUS[value]||'Other';
  const initials=name=>String(name||'')
    .trim().split(/\s+/u).filter(Boolean).slice(0,2)
    .map(part=>Array.from(part)[0]||'')
    .join('').toUpperCase()||'?';

  const avatar=(customer,large=false)=>el('span',{
    class:'cust-avatar'+(large?' cust-avatar-large':''),
    'aria-hidden':'true',
    text:initials(customer.name)
  });

  const relationship=customer=>el('span',{
    class:'cust-relationship',
    'data-status':customer.status,
    text:statusLabel(customer.status)
  });

  const metricKeys=['total','current','future','past'];
  const validCount=n=>Number.isSafeInteger(n) && n>=0;
  const formatCount=n=>new Intl.NumberFormat().format(n);

  function renderIntelligence(summary,state='ready',derivedLifecycle=false){
    const valid=state==='ready' && summary &&
      [...metricKeys,'other'].every(k=>validCount(summary[k])) &&
      summary.total===summary.current+summary.future+summary.past+summary.other;

    for(const key of metricKeys){
      const target=$(`[data-cust-metric="${key}"] strong`);
      if(target)target.textContent=valid?formatCount(summary[key]):'—';
    }

    $('#cust-intel-metrics')?.setAttribute(
      'aria-busy',String(state==='loading'));

    const status=$('#cust-intel-status');
    if(status){
      status.textContent=valid
        ? (derivedLifecycle
          ? 'Workspace-wide customer totals'
          : 'Recorded customer statuses · operational history restricted')+
          (summary.other?' · '+formatCount(summary.other)+' other records':'')
        : state==='loading'
          ? 'Loading customer intelligence…'
          : 'Customer intelligence unavailable.';
    }
  }

  function renderDirectory(result,state='ready'){
    const target=$('#cust-directory-status');
    if(!target)return;
    const d=result?.directory;
    const valid=state==='ready' && d &&
      ['matched','returned','limit'].every(k=>validCount(d[k])) &&
      d.limit>0 && d.returned<=d.limit &&
      d.returned<=d.matched &&
      Array.isArray(result.customers) &&
      d.returned===result.customers.length &&
      d.truncated===(d.matched>d.returned);

    target.textContent=valid
      ? 'Showing '+formatCount(d.returned)+' of '+
        formatCount(d.matched)+' matching customers'+
        (d.truncated?' · Refine your search to find more.':'')
      : state==='loading'
        ? 'Loading directory…'
        : 'Directory results unavailable.';
  }

  async function loadList(){
    const q=$('#cust-search')?.value||'',st=$('#cust-status')?.value||'';
    const request=++listRequest, current=currentWorkspace();
    renderIntelligence(null,'loading');
    renderDirectory(null,'loading');
    let result;
    try {
      result=await api(`/api/saas/customers?q=${encodeURIComponent(q)}&status=${encodeURIComponent(st)}`);
    } catch {
      if (request===listRequest && current()){
        list=[];
        renderIntelligence(null,'unavailable');
        renderDirectory(null,'unavailable');
        $('#cust-list').replaceChildren(el('p',{class:'portal-note',role:'status',text:'Customer directory unavailable. Change the search or reopen Customers to retry.'}));
      }
      return;
    }
    if(request!==listRequest || !current())return;
    if(!Array.isArray(result?.customers)){
      list=[];
      renderIntelligence(null,'unavailable');
      renderDirectory(null,'unavailable');
      $('#cust-list').replaceChildren(el('p',{class:'portal-note',role:'status',text:'Customer directory unavailable.'}));
      return;
    }
    renderIntelligence(
      result.summary,'ready',
      result.availability?.derived_lifecycle===true
    );
    renderDirectory(result);
    list=result.customers;
    $('#cust-list').replaceChildren(...(list.length?list.map(c=>el('button',{type:'button',class:'row-card cust-row'+(c.id===selected?' selected':''),onclick:()=>open(c.id)},
      el('header',{class:'cust-row-identity'},
        avatar(c),
        el('div',{class:'cust-row-contact'},
          el('b',{text:c.name}),
          el('div',{class:'muted',text:[c.phone,c.email].filter(Boolean).join(', ')||'No contact details'})),
        relationship(c)),
      el('small',{class:'muted',text:validCount(c.job_count)
        ? `${c.job_count} ${c.job_count===1?'job':'jobs'}${c.last_job_at?', last on '+new Date(c.last_job_at).toLocaleDateString('en-AU'):''}`
        : 'Job history restricted'}))):[el('div',{class:'empty-state'},el('b',{text:q||st?'No matching customers':'No customers yet'}),el('span',{text:q||st?'Try another search or status filter.':'Add one, or save an inbox conversation as a customer.'}))]));
  }
  const evidence=(count,reason,label)=>count?el('span',{class:'cust-chip ok',text:`${label}: ${count}`}):reason?el('span',{class:'cust-chip warn',title:reasons[reason]||reason,text:`${label}: ${reasons[reason]||reason}`}):el('span',{class:'cust-chip bad',text:`${label}: none yet`});
  async function open(id){
    selected=id;
    const request=++detailRequest, current=currentWorkspace();
    const active=()=>request===detailRequest && current();
    $('#cust-detail').replaceChildren(el('p',{class:'portal-note',role:'status',text:'Loading customer…'}));
    try{
      const d=await api('/api/saas/customers/'+encodeURIComponent(id)),c=d.customer;
      if(!active())return;
      const serviceJob=d.availability?.job_media===true
        ? d.jobs.find(job=>job.kind!=='product_order' && !job.scoped_read)
        : null;
      if(serviceJob)try{
        const media=await api(`/api/saas/work-orders/${serviceJob.id}/media`);
        if(active())reasons=media.reasons||reasons;
      }catch{}
      if(!active())return;
      const related=[['enquiries','Enquiries'],['quotes','Quotations'],['bookings','Bookings']]
        .map(([view,label])=>recordLink(view,{customer:c.id},label)).filter(Boolean);
      $('#cust-detail').replaceChildren(...[
        el('div',{class:'cust-profile-hero'},
          avatar(c,true),
          el('div',{class:'cust-profile-identity'},
            el('span',{class:'cust-profile-kicker',text:'CUSTOMER PROFILE'}),
            el('h2',{text:c.name}),
            relationship(c)),
          el('button',{
            class:'secondary-button compact cust-profile-edit',
            type:'button',text:'Edit customer',
            onclick:()=>{if(active())edit(c)}
          })),
        el('h3',{class:'cust-section-title',text:'Contact information'}),
        el('dl',{class:'cust-facts'},...[['Phone',c.phone],['Email',c.email],['Address',c.address],['Notes',c.notes]].filter(x=>x[1]).flatMap(([k,v])=>[el('dt',{text:k}),el('dd',{text:v})])),
        related.length ? el('nav',{class:'pl-actions signature-record-links','aria-label':'Related customer work'},related) : null,
        el('div',{class:'cust-section-heading'},
          el('h3',{class:'cust-section-title',text:'Commercial history'}),
          el('span',{class:'muted',text:d.availability?.jobs!==true
            ?'History unavailable'
            :d.availability?.full_job_history!==true
              ?'Authorised bookings only · limited history'
              :d.jobs.length===200
                ?'Showing up to 200 records'
                :formatCount(d.jobs.length)+' records shown'})),
        ...(d.jobs.length?d.jobs.map(j=>j.kind==='product_order' ? el('article',{class:'row-card'},el('b',{text:j.title}),el('span',{text:'Product order'}),recordLink('finsales',null,'Sales documents and fulfilment')) : el('article',{class:'row-card'},el('header',{},el('div',{},el('b',{text:j.title}),el('div',{class:'muted',text:`${when(j.start_at)}${j.address?', '+j.address:''}`})),el('span',{class:'status',text:String(j.status).replaceAll('_',' ')})),
          d.availability?.job_media===true && !j.scoped_read
            ? el('div',{class:'cust-evidence'},
                recordLink('jobs',{job:j.id},'Open job'),
                evidence(j.before_count,j.before_reason,'Before'),
                evidence(j.after_count,j.after_reason,'After'),
                el('button',{
                  class:'secondary-button compact',
                  type:'button',text:'Open photos',
                  onclick:()=>{if(active())openMedia(j.id,j.title)}
                }))
            : el('p',{
                class:'muted',
                text:'Restricted booking view · job evidence unavailable.'
              }))):[el('div',{class:'empty-state'},el('b',{text:d.availability?.jobs!==true
            ?'Job history unavailable'
            :d.availability?.full_job_history!==true
              ?'No authorised bookings shown'
              :'No jobs yet'}),
          el('span',{text:d.availability?.full_job_history===true
            ?'Link a job when you create it, under Jobs & Dispatch.'
            :'Job history is limited by your operational permissions.'}))]),
        d.availability?.conversations===true &&
        d.conversations.length && recordLink('unifiedinbox',null,'Inbox') ? el('p',{class:'muted',text:`${d.conversations.length===20?'At least ':''}${d.conversations.length} conversation${d.conversations.length===1?'':'s'} in the Inbox match this customer's contact details.`}):null].filter(Boolean));
      document.querySelectorAll('.cust-row').forEach(r=>r.classList.remove('selected'));loadList();
    }catch(e){if(active())$('#cust-detail').replaceChildren(el('p',{class:'portal-note',role:'status',text:'Customer unavailable.'}));}
  }
  let editRequest=0, savingCustomer=false;
  function edit(c){
    if(savingCustomer)return;
    editRequest++;
    const f=$('#cust-form'),dlg=$('#cust-dialog');f.reset();f.dataset.id=c?.id||'';
    $('#cust-dialog-title').textContent=c?'Edit customer':'Add customer';
    for(const k of ['name','email','phone','address','status','notes']){
      f.elements[k].value=k==='status'
        ? (c?.stored_status ?? c?.status ?? 'current')
        : (c?.[k] ?? '');
    }
    dlg.showModal();
  }
  $('#cust-new')?.addEventListener('click',()=>edit(null));
  $('#cust-form')?.addEventListener('submit',async e=>{
    if(e.submitter?.value!=='save')return;
    e.preventDefault();
    const f=e.target,dlg=$('#cust-dialog');
    if(savingCustomer || !dlg.open)return;
    const id=f.dataset.id,body=Object.fromEntries(new FormData(f));
    const current=currentWorkspace(),request=editRequest;
    const active=()=>current() && request===editRequest && dlg.open;
    const submit=e.submitter;
    savingCustomer=true;
    submit.disabled=true;
    f.setAttribute('aria-busy','true');
    try{
      const r=await api(
        id?'/api/saas/customers/'+encodeURIComponent(id):'/api/saas/customers',
        {method:id?'PATCH':'POST',body:JSON.stringify(body)}
      );
      if(!active())return;
      dlg.close();
      note('Customer saved.');
      await loadList();
      if(current() && request===editRequest &&
          !dlg.open && (id||r.id))open(id||r.id);
    }catch(x){
      if(active())note(x.message,true);
    }finally{
      savingCustomer=false;
      submit.disabled=false;
      f.removeAttribute('aria-busy');
    }
  });
  $('#cust-search')?.addEventListener('input',()=>{
    listRequest++;
    clearTimeout(loadList.t);
    renderDirectory(null,'loading');
    loadList.t=setTimeout(loadList,250);
  });
  $('#cust-status')?.addEventListener('change',()=>{
    clearTimeout(loadList.t);
    loadList();
  });

  // ---- job photos dialog: used by staff on their own jobs and by seniors everywhere ----
  async function openMedia(jobId,title){
    const dlg=$('#jobmedia-dialog'),body=$('#jm-body');
    const request=++mediaRequest,current=currentWorkspace();
    const active=()=>request===mediaRequest && current() && dlg.open;
    let drawRequest=0;
    $('#jm-title').textContent=title||'Job photos';
    body.replaceChildren(el('p',{role:'status',text:'Loading job evidence…'}));
    if(!dlg.open)dlg.showModal();
    async function draw(){
      if(!active())return;
      const revision=++drawRequest;
      const latest=()=>active() && revision===drawRequest;
      let d;
      try{d=await api(`/api/saas/work-orders/${jobId}/media`)}
      catch(e){
        if(latest())body.replaceChildren(el('p',{role:'status',text:e.message}));
        return;
      }
      if(!latest())return;
      reasons=d.reasons;
      const stage=(name,label)=>{
        const items=d.media.filter(m=>m.stage===name),miss=d.missing.find(m=>m.stage===name);
        const input=el('input',{type:'file',accept:'image/*,video/*',multiple:true,capture:null,hidden:true});
        input.onchange=async()=>{if(!active() || !input.files.length)return;const fd=new FormData();fd.append('stage',name);[...input.files].slice(0,10).forEach(x=>fd.append('files',x));try{await api(`/api/saas/work-orders/${jobId}/media`,{method:'POST',body:fd});if(active()){note('Added.');draw();loadList()}}catch(e){if(active())note(e.message,true)}};
        const sel=el('select',{'aria-label':'Why is there no '+name+' photo?'},el('option',{value:'',text:'No photo? Choose why'}),...Object.entries(d.reasons).map(([k,v])=>el('option',{value:k,text:v})));
        const noteBox=el('input',{placeholder:'Short note (needed for Other)',maxlength:'500'});
        const save=el('button',{type:'button',class:'secondary-button compact',text:'Save reason',onclick:async()=>{if(!active())return;if(!sel.value)return note('Choose a reason first.',true);try{await api(`/api/saas/work-orders/${jobId}/media-reason`,{method:'POST',body:JSON.stringify({stage:name,reason_code:sel.value,note:noteBox.value})});if(active()){note('Reason saved.');draw();loadList()}}catch(e){if(active())note(e.message,true)}}});
        return el('section',{class:'jm-stage'},el('h3',{text:label}),
          el('div',{class:'jm-grid'},...items.map(m=>el('figure',{},m.kind==='photo'?el('img',{src:`/api/saas/job-media/${m.id}/file`,alt:m.original_name,loading:'lazy'}):el('video',{src:`/api/saas/job-media/${m.id}/file`,controls:true,preload:'metadata',playsinline:true}),
            SENIOR.includes(role())?el('button',{type:'button',class:'media-del',text:'Remove',onclick:async()=>{if(!active() || !confirm('Remove this file?') || !active())return;try{await api('/api/saas/job-media/'+m.id,{method:'DELETE'});if(active()){draw();loadList()}}catch(e){if(active())note(e.message,true)}}}):null))),
          miss&&!items.length?el('p',{class:'cust-chip warn',text:`No ${name} photo: ${d.reasons[miss.reason_code]||miss.reason_code}${miss.note?' ('+miss.note+')':''}`}):null,
          el('div',{class:'jm-actions'},el('button',{type:'button',class:'primary-button compact',text:'Add photo or video',onclick:()=>{if(active())input.click()}}),input),
          items.length?null:el('div',{class:'jm-reason'},sel,noteBox,save));
      };
      body.replaceChildren(stage('before','Before'),stage('after','After'));
    }
    await draw();
  }
  function clearMedia(){
    mediaRequest++;
    $('#jm-body')?.replaceChildren();
    if($('#jm-title'))$('#jm-title').textContent='Job photos';
  }
  $('#jobmedia-dialog')?.addEventListener('close',()=>{
    if(!$('#jobmedia-dialog').open)clearMedia();
  });
  $('#jm-close')?.addEventListener('click',()=>{
    clearMedia();
    $('#jobmedia-dialog').close();
  });
  document.addEventListener('click',e=>{const b=e.target.closest('[data-job-media]');if(b)openMedia(b.dataset.jobMedia,b.dataset.jobTitle)});
  window.SuperProJobMedia={open:openMedia};

  function clearJobCustomers(){
    selectorRequest++;
    const sel=$('#job-customer'),field=$('#job-customer-field');
    if(sel)sel.replaceChildren(el('option',{value:'',text:'No customer linked'}));
    if(field)field.hidden=true;
  }
  async function fillJobCustomers(){
    clearJobCustomers();
    const allowed=()=>window.GDS_SESSION?.access?.mode==='custom'
      ?window.SuperProCan('customers'):SENIOR.includes(role());
    if(!allowed())return;
    const request=selectorRequest,current=currentWorkspace();
    try{
      const c=(await api('/api/saas/customers')).customers;
      if(request!==selectorRequest || !current() || !allowed())return;
      const sel=$('#job-customer'),field=$('#job-customer-field');
      if(sel && field){
        sel.replaceChildren(el('option',{value:'',text:'No customer linked'}),...c.map(x=>el('option',{value:x.id,text:x.name})));
        field.hidden=false;
      }
    }catch{}
  }
  function clearCustomers() {
    listRequest++; detailRequest++; editRequest++;
    clearMedia();
    clearJobCustomers();
    if($('#jobmedia-dialog')?.open)$('#jobmedia-dialog').close();
    list=[]; selected=''; reasons={};
    renderIntelligence(null,'unavailable');
    renderDirectory(null,'unavailable');
    clearTimeout(loadList.t);
    $('#cust-list')?.replaceChildren();
    $('#cust-detail')?.replaceChildren();
    const form=$('#cust-form');
    if(form){
      form.reset();
      delete form.dataset.id;
    }
    if ($('#cust-dialog')?.open) $('#cust-dialog').close();
  }
  window.addEventListener('superpro:context-invalidated', clearCustomers);
  window.addEventListener('superpro:access-changed', clearCustomers);
  onView('customers',{enter() {
    loadList();
    const customer=recordParameter('customer');
    if(customer)open(customer);
  },leave(){detailRequest++;listRequest++;clearTimeout(loadList.t);}});
  onView('jobs',{enter:fillJobCustomers,leave:clearJobCustomers});
})();

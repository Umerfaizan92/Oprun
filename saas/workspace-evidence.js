(() => {
  const root=document.querySelector('#owner-evidence-register');
  const {el,api,role,onView}=window.SuperProUI;
  const copy=window.OprunEvidenceCopy;
  const path='/api/saas/c03/evidence';
  const categories=['business_identity','licence','professional_registration','insurance','training','competency','work_eligibility','operating_condition'];
  const conditions=['scope_limited','supervision_reported','hours_limited','location_limited'];
  let epoch=0, active=false, available=false;
  let page, cursor, nextCursor, retryFirst=false, detail, latest, message, busy, editor, pending;
  const language=()=>String(window.OprunLocale?.locale||'en').split('-')[0];
  const t=key=>copy[key]?.[['en','hi','ur','ar'].indexOf(language())]??copy[key]?.[0]??'';
  const canUse=()=>role()==='owner'&&window.GDS_SESSION?.c03_owner_register===true;
  const alive=token=>active&&token===epoch&&canUse();
  const button=(key,click,disabled=false,primary=false)=>el('button',{type:'button',
    class:primary?'primary-button':'secondary-button',text:t(key),onclick:click,disabled});
  const actions=(...nodes)=>el('div',{class:'evidence-actions'},nodes);
  const label=(key,node)=>el('label',{},el('span',{text:t(key)}),node);
  const option=([value,text])=>el('option',{value,text});
  const select=(name,choices,value)=> {
    const node=el('select',{name},choices.map(option));
    node.value=value??'';
    return node;
  };
  const options=keys=>keys.map(key=>[key,t(key)]);
  const empty=()=>[['',t('none')]];
  const safeError=error=>{
    if([401,403,404,402].includes(error.status))return 'unavailable';
    if(error.status===400)return 'invalid';
    if(error.status===409)return 'stale';
    return 'failed';
  };
  function reset(){
    epoch++;
    retryFirst=false;
    available=false;
    page=[];cursor=null;nextCursor=null;detail=null;latest=null;message=null;busy=false;editor=null;
    root.hidden=true;
    root.replaceChildren();
  }
  function unavailable(){
    retryFirst=false;
    page=[];detail=null;latest=null;editor=null;pending=null;nextCursor=null;message='unavailable';
  }
  async function load(after=null){
    const token=++epoch;
    busy=true;message=null;render();
    let recovered=false;
    try{
      for(;;){
        try{
          const data=await api(path+'?limit=10'+(after?'&cursor='+encodeURIComponent(after):''));
          if(!alive(token))return;
          if(!Array.isArray(data.items))throw new Error();
          available=true;page=data.items;cursor=after;nextCursor=data.nextCursor;
          retryFirst=false;
          if(recovered)message='paginationRecovered';
          return true;
        }catch(error){
          if(!alive(token))return;
          const invalidPage=error.status===400&&error.payload?.code==='C03_INVALID_PAGE';
          if(after&&invalidPage){
            page=[];cursor=null;nextCursor=null;
            after=null;recovered=true;retryFirst=true;
            render();
            continue;
          }
          const key=invalidPage?'failed':safeError(error);
          if(key==='unavailable')unavailable();
          else {
            if(error.payload?.code==='C03_RETRY')available=true;
            message=key;
          }
          return;
        }
      }
    }finally{if(alive(token)){busy=false;render()}}
  }
  async function open(id,revision=null){
    const token=++epoch;
    editor=null;busy=true;message=null;render();
    try{
      const record=await api(path+'/'+encodeURIComponent(id)+(revision?'?revision='+revision:''));
      if(!alive(token))return;
      detail=record;
      if(!revision)latest=record.revision;
    }catch(error){
      if(!alive(token))return;
      if(safeError(error)==='unavailable')unavailable();
      else message=safeError(error);
    }finally{if(alive(token)){busy=false;render()}}
  }
  async function beginCreate(){
    const token=++epoch;
    busy=true;message=null;render();
    try{
      const [config,people]=await Promise.all([api('/api/saas/workspace-configuration'),api('/api/saas/workers')]);
      if(!alive(token))return;
      if(!config.revision){message='config';return}
      editor={config,workers:people.workers.filter(w=>!['archived','inactive'].includes(w.status))
        .map(w=>[w.id,w.full_name]),draft:{subject:'organisation',status:'not_supplied',method:'none'}};
    }catch(error){
      if(!alive(token))return;
      if(safeError(error)==='unavailable')unavailable();
      else message=safeError(error);
    }finally{if(alive(token)){busy=false;render()}}
  }
  function beginRevise(){
    editor={record:detail,draft:{status:detail.status,method:detail.method,issuer:detail.issuer,
      maskedReference:detail.masked_reference,issuedOn:detail.issued_on,effectiveOn:detail.effective_on,
      expiresOn:detail.expires_on,sourceRef:detail.source_ref,conditionCodes:detail.condition_codes}};
    message=null;render();
  }
  async function submit(){
    const state=editor, d=state.draft, token=epoch;
    if(busy)return;
    const metadata=Object.fromEntries(['issuer','maskedReference','issuedOn','effectiveOn','expiresOn','sourceRef']
      .map(key=>[key,d.status==='not_supplied'?null:d[key]||null]));
    Object.assign(metadata,{status:d.status,method:d.status==='not_supplied'?'none':d.method,
      conditionCodes:d.status==='not_supplied'?[]:d.conditionCodes||[]});
    const payload=state.record?{action:'revise',evidenceId:state.record.evidence_id,expectedRevision:state.record.revision,metadata}:
      {action:'create',subject:d.subject==='worker'?{kind:'worker',workerId:d.worker}:{kind:'organisation'},
        category:d.category,configRevision:state.config.revision,activityKey:d.activity||null,locationCode:d.location||null,metadata};
    state.command??={key:crypto.randomUUID(),body:JSON.stringify(payload)};
    busy=true;message=null;render();
    try{
      const result=await api(path,{method:'POST',headers:{'Idempotency-Key':state.command.key},body:state.command.body});
      if(!alive(token))return;
      if(result?.ok!==true||!result.evidence_id)throw new Error();
      editor=null;
      if(await load())await open(result.evidence_id);
    }catch(error){
      if(!alive(token))return;
      const code=error.payload?.code;
      if(error.status===409&&['C03_COMMAND_CONFLICT','C03_REVISION_CONFLICT'].includes(code)){
        state.command=null; state.stale=true; message='stale';
      }else if(error.status===400&&code==='C03_INVALID_METADATA'){
        state.command=null;message='invalid';
      }else if([401,403,404,402].includes(error.status))unavailable();
      else message='pending';
    }finally{if(alive(token)){busy=false;render()}}
  }
  function form(){
    const state=editor,d=state.draft;
    const fields=el('fieldset',{disabled:busy||!!state.command||state.stale});
    const update=(key,node,redraw=false)=> {
      node.addEventListener(redraw?'change':'input',()=>{
        d[key]=node.value;
        if(key==='activity')d.location='';
        if(key==='subject'&&d.subject==='organisation'&&d.sourceRef==='worker_statement_reported')d.sourceRef='';
        if(key==='status'&&d.status!=='not_supplied'&&d.method==='none')d.method='owner_declaration';
        if(redraw){render();root.querySelector('[name="'+key+'"]')?.focus()}
      });
      return node;
    };
    const pick=(key,values,redraw=false)=>label(key,update(key,select(key,values,d[key]),redraw));
    const grid=el('div',{class:'evidence-grid'});
    if(!state.record){
      const activities=state.config.configuration.activities;
      const locations=activities.find(a=>a.key===d.activity)?.operating_context?.declaration?.locations||[];
      grid.append(pick('subject',options(['organisation','worker']),true));
      if(d.subject==='worker')grid.append(pick('worker',[['',t('choose')],...state.workers]));
      grid.append(pick('category',[['',t('choose')],...options(categories)]),
        pick('activity',[...empty(),...activities.map(a=>[a.key,a.label])],true),
        pick('location',[...empty(),...locations.map(l=>[l.code,l.code])]));
      fields.append(el('p',{text:t('scope')+' · '+state.config.revision}));
    }
    const statuses=state.record?.status==='submitted'?['submitted']:state.record?['declared','submitted']:['not_supplied','declared','submitted'];
    if(!statuses.includes(d.status))d.status=statuses[0];
    grid.append(pick('status',options(statuses),true));
    if(d.status!=='not_supplied'){
      if(!['owner_declaration','owner_attestation'].includes(d.method))d.method='owner_declaration';
      grid.append(pick('method',options(['owner_declaration','owner_attestation'])),
        ...['issuer','maskedReference','issuedOn','effectiveOn','expiresOn'].map(key=>label(key,
          update(key,el('input',{name:key,value:d[key]||'',type:key.endsWith('On')?'date':'text',
            maxlength:key==='issuer'?150:key==='maskedReference'?8:null,autocomplete:'off'})))),
        pick('sourceRef',[...empty(),...options(['subscriber_statement',
          ...(d.subject==='worker'||state.record?.kind==='worker'?['worker_statement_reported']:[])])]));
      const checks=el('fieldset',{},el('legend',{text:t('conditionCodes')}));
      for(const condition of conditions){
        const check=el('input',{type:'checkbox',checked:d.conditionCodes?.includes(condition)});
        check.onchange=()=>{
          const current=new Set(d.conditionCodes||[]);
          if(check.checked)current.add(condition);else current.delete(condition);
          d.conditionCodes=[...current];
        };
        checks.append(el('label',{class:'evidence-row'},el('span',{text:t(condition)}),check));
      }
      grid.append(checks);
    }
    fields.append(grid);
    return el('form',{onsubmit:event=>{event.preventDefault();submit()}},
      el('h3',{text:t(state.record?'revise':'add')}),fields,
      actions(state.stale?button('reload',()=>state.record?open(state.record.evidence_id):beginCreate(),busy,true):
        el('button',{type:'submit',class:'primary-button',disabled:busy,text:t(state.command?'retry':'save')}),
      button('close',()=>{editor=null;message=null;render()},busy||!!state.command)));
  }
  function recordPanel(){
    const current=detail.revision===latest;
    const pairs=[['category',t(detail.category)],['subject',t(detail.kind)],['status',t(detail.status)],
      ['method',t(detail.method)],['scope',detail.config_revision],['activity',detail.activity_key],
      ['location',detail.location_key],['jurisdiction',detail.country_code?[detail.country_code,detail.subdivision_code].filter(Boolean).join(' · '):t('unresolved')],
      ['issuer',detail.issuer],['maskedReference',detail.masked_reference],['issuedOn',detail.issued_on],
      ['effectiveOn',detail.effective_on],['expiresOn',detail.expires_on],['sourceRef',t(detail.source_ref)],
      ['conditionCodes',(detail.condition_codes||[]).map(t).join(', ')]];
    return el('section',{},
      el('h3',{text:t(current?'current':'history')+' · '+t('revision')+' '+detail.revision}),
      el('dl',{class:'evidence-grid'},pairs.filter(([,value])=>value).map(([key,value])=>
        el('div',{},el('dt',{text:t(key)}),el('dd',{text:value})))),
      actions(button('older',()=>open(detail.evidence_id,detail.revision-1),busy||detail.revision<=1),
        button('newer',()=>open(detail.evidence_id,detail.revision+1),busy||current),
        current&&button('revise',beginRevise,busy,true),button('close',()=>{detail=null;latest=null;message=null;render()},busy)));
  }
  function render(){
    if(!available||!active||!canUse()){root.hidden=true;root.replaceChildren();return}
    root.hidden=false;root.dir=['ur','ar'].includes(language())?'rtl':'ltr';
    root.replaceChildren(el('h2',{text:t('title')}),el('p',{class:'muted',text:t('disclaimer')}),
      el('p',{role:message?'alert':'status',text:t(message||(busy?'loading':null)),hidden:!message&&!busy}),
      editor?form():detail?recordPanel():el('div',{},
        actions(button('add',beginCreate,busy,true),button('first',()=>load(),busy||!cursor),
          button('next',()=>load(nextCursor),busy||!nextCursor),
          retryFirst&&button('retry',()=>load(),busy)),
        !page.length&&!busy&&el('p',{text:t('empty')}),
        el('div',{class:'record-list'},page.map(item=>el('article',{class:'row-card evidence-row'},
          el('div',{},el('strong',{text:t(item.category)}),
            el('p',{class:'muted',text:[t(item.kind),t(item.status),t('revision')+' '+item.revision].join(' · ')})),
          button('open',()=>open(item.evidence_id),busy))))));
  }
  onView('workforce',{enter:async()=>{
    if(active)return;
    reset();active=true;
    if(canUse()&&await load()&&pending){editor=pending;pending=null;message='pending';render()}
  },leave:()=>{pending=editor?.command?editor:null;active=false;reset()}});
  for(const event of ['superpro:workspace-ready','superpro:access-changed']){
    window.addEventListener(event,()=>{pending=null;reset();if(active&&canUse())load()});
  }
  window.addEventListener('oprun:locale-changed',render);
  document.getElementById('logout')?.addEventListener('click',()=>{pending=null;active=false;reset()},true);
  reset();
})();

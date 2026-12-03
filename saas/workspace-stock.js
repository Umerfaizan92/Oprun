// Stock & Supplies: levels, reorder hints, and recording what a job used. DOM built with textContent only.
(()=>{
  const {el,api,onView,money,role,note}=window.SuperProUI;
  const $=s=>document.querySelector(s);
  const SENIOR=['owner','admin','manager','super_admin','director'];
  const STATUS={ok:['In stock','ok'],low:['Running low','warn'],out:['Out of stock','bad'],excess:['Not moving','info']};
  let items=[];
  const t = (key,fallback) => window.OprunLocale?.t?.('c02.stock.'+key,{}) ?? fallback;
  const counted = (atoms,unit) => atoms == null ? t('unknown','Unknown') : Number(Number(atoms)/1000000).toLocaleString('en-AU',{maximumFractionDigits:6})+' '+unit;
  const commandKeys=new WeakMap();
  function stockCommand(element, path, body) {
    let entries=commandKeys.get(element);
    if (!entries) commandKeys.set(element,entries=new Map());
    const encoded=JSON.stringify(body), tag=path+'@'+encoded;
    let command=entries.get(tag);
    if (command?.pending) return command.pending;
    if (!command) {
      command={key:crypto.randomUUID(),pending:null};
      entries.set(tag,command);
    }
    command.pending=Promise.resolve().then(() => api(path,{
      method:'POST',headers:{'Idempotency-Key':command.key},body:encoded,
    })).then(result => {
      if (result?.ok!==true) throw new Error('The stock response could not be verified. Retry to check its outcome.');
      entries.delete(tag);
      return result;
    }).catch(error => {
      if (error.status===409 && error.payload?.ok===false && typeof error.payload.code==='string') entries.delete(tag);
      else command.pending=null;
      throw error;
    });
    return command.pending;
  }
  const num=v=>Number(v).toLocaleString('en-AU',{maximumFractionDigits:2});

  async function load(){
    const current=window.SuperProUI.currentWorkspace();
    let d;try{d=await api('/api/saas/stock')}catch(e){if(current())note(e.message,true);return}
    if(!current())return;
    items=d.items;const s=d.summary;
    $('#stock-kpis').replaceChildren(
      ...[['Items tracked',String(s.count),'Products you keep'],['Stock value',money(s.value_cents),'At cost'],['Running low',String(s.low+s.out),`${s.out} out of stock`],['Not moving',String(s.excess),'Sitting on the shelf 60+ days']]
        .map(([l,v,sub],i)=>el('article',{class:'panel finance-kpi'+(i===2&&s.low+s.out?' fin-warn':'')},el('small',{text:l}),el('strong',{text:v}),el('span',{text:sub}))));
    $('#stock-reorder').replaceChildren(...(d.reorder.length?d.reorder.map(i=>el('article',{class:'row-card'},el('header',{},el('div',{},el('b',{text:i.name}),el('div',{class:'muted',text:`${num(i.on_hand)} ${i.unit} left${i.supplier?', supplier '+i.supplier:''}`})),el('strong',{text:`Order ${num(i.suggested_order)} ${i.unit}`})))):[el('div',{class:'empty-state'},el('b',{text:'Nothing to order'}),el('span',{text:'Items appear here when they reach the reorder level you set.'}))]));
    $('#stock-top').replaceChildren(...(d.most_used.length?d.most_used.map(i=>el('article',{class:'row-card'},el('header',{},el('b',{text:i.name}),el('strong',{text:`${num(i.used_30d)} ${i.unit}`})))):[el('div',{class:'empty-state'},el('b',{text:'No usage yet'}),el('span',{text:'Record what each job used and the busiest items show here.'}))]));
    const list=$('#stock-list');
    const locationButton=el('button',{class:'secondary-button',type:'button',text:'Manage stock locations',onclick:manageLocations});
    list.replaceChildren(...(d.owner_operations ? [locationButton] : []),...(items.length?items.map(i=>{const [label,tone]=i.status==='reconciliation_required' ? [t('review','Reconciliation required'),'warn'] : STATUS[i.status];
      return el('article',{class:'row-card signature-operation-record'},el('header',{},el('div',{},el('b',{text:i.name}),i.location ? el('span',{class:'status-pill',text:i.location.label}) : null,el('div',{class:'muted',text:i.status==='reconciliation_required' ? t('review','Reconciliation required') : i.available_atoms === undefined ? `${num(i.on_hand)} ${i.unit} on hand, ${money(i.cost_cents)} each${i.days_left!==null?`, about ${i.days_left} days left at this pace`:''}` : `On hand: ${counted(i.ledger_atoms,i.unit)} · ${t('available','Verified available')}: ${counted(i.available_atoms,i.unit)} · ${t('reserved','Reserved')}: ${counted(i.held_atoms,i.unit)}`})),el('span',{class:`status-pill ${tone}`,text:label})),
        el('div',{class:'cust-evidence'},el('button',{class:'secondary-button compact',type:'button',text:'Update stock',onclick:()=>move(i)}),el('button',{class:'secondary-button compact',type:'button',text:'Edit',onclick:()=>edit(i)}),d.owner_operations ? el('button',{class:'secondary-button compact',type:'button',text:t('operations','Stock operations'),onclick:()=>operations(i)}) : null))}):[el('div',{class:'empty-state'},el('b',{text:'No items yet'}),el('span',{text:'Add what you sell or use on jobs. Not every business needs this section.'}))]));
  }
  async function manageLocations() {
    const current=window.SuperProUI.currentWorkspace();
    const path='/api/saas/stock/locations';
    let data;
    try { data=await api(path); } catch(error) { if(current()) note(error.message,true); return; }
    if (!current()) return;
    const dialog=el('dialog',{'aria-label':'Stock locations'},el('h2',{text:'Stock locations'}));
    const status=el('p',{role:'status'});
    const label=id=>data.sites.find(site=>site.id===id)?.label ?? '';
    const option=(value,text)=>el('option',{value,text});
    function field(name,title,options) {
      const input=options ? el('select',{name,required:true},option('','Choose'),...options) :
        el('input',{name,required:true,maxlength:name==='quantity'?15:name==='reason'?160:80});
      return el('label',{},title,input);
    }
    function form(action,title,...fields) {
      const button=el('button',{type:'submit',text:title,class:'secondary-button'});
      const f=el('form',{class:'portal-form'},el('h3',{text:title}),...fields,button);
      f.onsubmit=async e=>{
        e.preventDefault();
        if (!current() || button.disabled) return;
        button.disabled=true;
        try {
          await stockCommand(f,path,{action,...Object.fromEntries(new FormData(f))});
          dialog.close();
          if (current()) { load(); manageLocations(); }
        } catch(error) {
          if (current()) status.textContent=error.payload?.error || error.message;
          button.disabled=false;
        }
      };
      return f;
    }
    const poolOptions=data.pools.map(pool=>option(pool.item,pool.name+' · '+label(pool.site)));
    const enrolled=items.filter(item=>!item.location && item.sku && item.ledger_atoms==='0' && !item.reconciliation_required);
    dialog.append(el('button',{type:'button',text:'Close',onclick:()=>dialog.close()}),
      el('ul',{},...data.sites.map(site=>el('li',{text:site.label+' · '+site.type}))),
      form('approve_site','Create stock location',field('label','Location name'),
        field('type','Location type',['warehouse','retail','workshop','distribution','vehicle','other'].map(type=>option(type,type)))),
      data.sites.length && enrolled.length ? form('bind_empty_pool','Bind an unused item',
        field('site','Stock location',data.sites.map(site=>option(site.id,site.label))),
        field('item','Enrolled item',enrolled.map(item=>option(item.id,item.name+' · '+item.sku)))) : null,
      data.pools.length>1 ? form('transfer','Transfer stock',field('from','Source pool',poolOptions),
        field('to','Destination pool',poolOptions.map(node=>node.cloneNode(true))),
        field('quantity','Quantity'),field('reason','Reason')) : null,
      status);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
  }
  async function operations(item) {
    const path='/api/saas/stock/items/'+encodeURIComponent(item.id)+'/operations';
    let view=null;
    try { if (item.held_atoms !== undefined) view=await api(path); } catch (error) { return note(error.message,true); }
    const heading=el('h2',{text:item.name});
    const dialog=el('dialog',{'aria-label':item.name},heading);
    dialog.append(el('button',{type:'button',text:t('close','Close'),onclick:()=>dialog.close()}));
    function control(title, action, fields, revision) {
      const form=el('form',{},el('h3',{text:title}));
      for (const [name,label] of fields) form.append(el('label',{},el('span',{text:label}),el('input',{name,required:true,inputmode:'decimal'})));
      form.append(el('button',{type:'submit',class:'secondary-button',text:t('record','Record')}));
      form.onsubmit=async event=>{
        event.preventDefault();
        const data=Object.fromEntries(new FormData(form));
        if (action==='enroll') {
          const parts=/^([01])(?:\.([0-9]{1,6}))?$|^\.([0-9]{1,6})$/.exec(data.increment.trim());
          const atoms=parts ? BigInt(parts[1] || '0')*1000000n + BigInt((parts[2] || parts[3] || '').padEnd(6,'0')) : 0n;
          if (atoms<1n || atoms>1000000n) return note(t('invalidIncrement','Enter an increment from 0.000001 to 1, with at most six decimal places.'),true);
          delete data.increment;
          Object.assign(data,{unit:item.unit,quantumAtoms:Number(atoms)});
        }
        if (revision) Object.assign(data,revision);
        const button=form.querySelector('button');
        if (button.disabled) return;
        button.disabled=true;
        try {
          await stockCommand(form,path,{action,...data});
          dialog.close();
          await load();
        } catch (error) {note(error.message,true);}
        finally {button.disabled=false;}
      };
      dialog.append(form);
    }
    if (!view) control(t('enrol','Enrol stock'),'enroll',[['increment',t('increment','Quantity increment (for example, 0.25)')]]);
    else {
      const {stock,commitments}=view;
      const rows=[['available','Verified available',stock.available_atoms],['reserved','Reserved',stock.held_atoms],
        ['observed','Last physical observation',stock.counted_atoms]];
      for (const [key,fallback,value] of rows) dialog.append(el('p',{text:t(key,fallback)+': '+counted(value,item.unit)}));
      const input=[['quantity',t('quantity','Quantity')]];
      control(t('observe','Record physical count'),'observe',input);
      if (stock.reconciliation_required) control(t('recount','Reconcile with a recount'),'recount',input);
      for (const line of commitments) control(t('release','Release reservation')+' '+line.order_id,'release',input,
        {lineId:line.line_id,expectedRevision:line.revision});
    }
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
  }
  function edit(i){
    const f=$('#stock-item-form');f.reset();f.dataset.id=i?.id||'';$('#stock-item-title').textContent=i?'Edit item':'Add item';
    if(i){f.elements.name.value=i.name;f.elements.sku.value=i.sku||'';f.elements.unit.value=i.unit;f.elements.cost.value=(i.cost_cents/100).toFixed(2);f.elements.reorder_level.value=i.reorder_level;f.elements.reorder_qty.value=i.reorder_qty;f.elements.supplier.value=i.supplier||''}
    $('#stock-item-dialog').showModal();
  }
  $('#stock-new')?.addEventListener('click',()=>edit(null));
  $('#stock-item-form')?.addEventListener('submit',async e=>{
    if(e.submitter?.value!=='save')return;e.preventDefault();
    const f=e.target,id=f.dataset.id,b=Object.fromEntries(new FormData(f));
    try{await api(id?'/api/saas/stock/items/'+id:'/api/saas/stock/items',{method:id?'PATCH':'POST',body:JSON.stringify(b)});$('#stock-item-dialog').close();note('Saved.');load()}catch(x){note(x.message,true)}
  });

  async function jobOptions(){try{return (await api('/api/saas/work-orders')).jobs}catch{return []}}
  async function move(item,presetJob){
    const f=$('#stock-move-form');f.reset();f.dataset.id=item.id;$('#stock-move-title').textContent='Update '+item.name;
    const jobs=await jobOptions();f.elements.work_order_id.replaceChildren(el('option',{value:'',text:'Choose a job'}),...jobs.map(j=>el('option',{value:j.id,text:j.title,selected:j.id===presetJob?true:null})));
    for (const option of f.elements.kind.options) option.disabled=Boolean(item.location) && !['in','adjust'].includes(option.value);
    f.elements.kind.value=presetJob && !item.location?'use':'in';sync();$('#stock-move-dialog').showModal();
  }
  function sync(){const f=$('#stock-move-form'),k=f.elements.kind.value;$('#stock-job-field').hidden=k!=='use';$('#stock-cost-field').hidden=k!=='in';$('#stock-qty-label').textContent=k==='adjust'?'Counted quantity':'Quantity';f.elements.work_order_id.required=k==='use'}
  $('#stock-move-form')?.elements.kind.addEventListener('change',sync);
  $('#stock-move-form')?.addEventListener('submit',async e=>{
    if(e.submitter?.value!=='save')return;e.preventDefault();
    const f=e.target,b=Object.fromEntries(new FormData(f));for(const k of ['unit_cost','work_order_id','note'])if(!b[k])delete b[k];
    const button=e.submitter;
    if (button.disabled) return;
    button.disabled=true;
    try{const r=await stockCommand(f,`/api/saas/stock/items/${f.dataset.id}/move`,b);$('#stock-move-dialog').close();note(r.on_hand===undefined?t('recorded','Stock movement recorded.'):`Saved. ${num(r.on_hand)} left.`);load()}catch(x){note(x.message,true)}finally{button.disabled=false}
  });

  // Field staff: "Materials used" on their own job (no costs or levels shown).
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-job-stock]');if(!b)return;
    let choices=[];try{choices=(await api('/api/saas/stock/choices')).items}catch{}
    if(!choices.length)return note('No stock items have been set up yet.',true);
    const f=$('#stock-move-form');f.reset();f.dataset.id='';$('#stock-move-title').textContent='Materials used on '+(b.dataset.jobTitle||'this job');
    const pick=el('select',{name:'item',required:true,'aria-label':'Item'},el('option',{value:'',text:'Choose an item'}),...choices.map(c=>el('option',{value:c.id,text:`${c.name} (${c.unit})`})));
    f.elements.kind.value='use';f.elements.kind.parentElement.hidden=true;
    f.elements.work_order_id.replaceChildren(el('option',{value:b.dataset.jobStock,text:b.dataset.jobTitle,selected:true}));
    let holder=$('#stock-item-pick');if(!holder){holder=el('label',{id:'stock-item-pick'},el('span',{text:'Item'}));f.insertBefore(holder,f.children[1])}holder.replaceChildren(el('span',{text:'Item'}),pick);holder.hidden=false;
    sync();$('#stock-job-field').hidden=true;$('#stock-move-dialog').showModal();
    pick.onchange=()=>{f.dataset.id=pick.value};
    $('#stock-move-dialog').addEventListener('close',()=>{f.elements.kind.parentElement.hidden=false;holder.hidden=true},{once:true});
  });
  onView('stock',{enter:load});
})();

// Stock & Supplies: levels, reorder hints, and recording what a job used. DOM built with textContent only.
(()=>{
  const {el,api,onView,money,role,note}=window.SuperProUI;
  const $=s=>document.querySelector(s);
  const SENIOR=['owner','admin','manager','super_admin','director'];
  const STATUS={available:['Verified availability','ok'],ok:['In stock','ok'],low:['Running low','warn'],out:['Out of stock','bad'],excess:['Not moving','info']};
  let items=[];
  let stockData=null, loadRevision=0;
  let inventoryActive=false, refreshTimer=null;
  let lastRefresh=0;
  const formContexts=new WeakMap();
  function bindForm(form,inventory=true){
    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    formContexts.set(form,()=>current() &&
      (!inventory || (revision===loadRevision && stockData?.owner_operations===true)));
  }
  function validForm(form){
    return formContexts.get(form)?.()===true &&
      form.closest('dialog')?.open===true;
  }
  const stockDialogs=()=>document.querySelectorAll(
    '#stock-item-dialog[open],#stock-move-dialog[open],dialog.stock-operation-dialog[open]'
  );
  function clearStock(message){
    items=[];stockData=null;
    for(const id of ['stock-kpis','stock-list','stock-reorder','stock-top'])
      $('#'+id)?.replaceChildren();
    $('#stock-result-count').textContent='';
    $('#stock-load-status').textContent=message;
    $('#stock-new').disabled=true;
    $('#stock-kpis').setAttribute('aria-busy','true');
  }
  const t = (key,fallback) => window.OprunLocale?.t?.('c02.stock.'+key,{}) ?? fallback;
  function counted(atoms,unit){
    if(atoms==null)return t('unknown','Unknown');
    if(typeof atoms!=='string' || !/^-?[0-9]+$/.test(atoms))
      return 'Quantity unavailable';
    try{
      const n=BigInt(atoms);
      const absolute=n<0n?-n:n;
      const whole=(absolute/1000000n).toLocaleString('en-AU');
      const fraction=(absolute%1000000n).toString()
        .padStart(6,'0').replace(/0+$/,'');
      return (n<0n?'-':'')+whole+
        (fraction?'.'+fraction:'')+' '+unit;
    }catch{
      return 'Quantity unavailable';
    }
  }
  const commandKeys=new WeakMap();
  function stockCommand(element, path, body) {
    if(!validForm(element))
      return Promise.reject(new Error('This stock form is no longer current. Reopen it before continuing.'));
    let entries=commandKeys.get(element);
    if (!entries) commandKeys.set(element,entries=new Map());
    const encoded=JSON.stringify(body), tag=path+'@'+encoded;
    let command=entries.get(tag);
    if (command?.pending) return command.pending;
    if (!command) {
      command={key:crypto.randomUUID(),pending:null};
      entries.set(tag,command);
    }
    command.pending=Promise.resolve().then(() => {
      if(!validForm(element))throw new Error('Stock context changed.');
      return api(path,{
      method:'POST',headers:{'Idempotency-Key':command.key},body:encoded,
      });
    }).then(result => {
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
  const num=v=>v==null || !Number.isFinite(Number(v))
    ? 'Unknown'
    : Number(v).toLocaleString('en-AU',{maximumFractionDigits:6});

  async function load(){
    const current=window.SuperProUI.currentWorkspace();
    const revision=++loadRevision;
    lastRefresh=Date.now();
    clearStock('Loading inventory...');
    let d;
    try{d=await api('/api/saas/stock')}
    catch(e){
      if(current() && revision===loadRevision){
        clearStock('Inventory unavailable. Please try again.');
        $('#stock-kpis').setAttribute('aria-busy','false');
        note(e.message,true);
      }
      return;
    }
    if(!current() || revision!==loadRevision)return;
    if(!Array.isArray(d?.items) || !d.summary){
      clearStock('Inventory response could not be verified.');
      $('#stock-kpis').setAttribute('aria-busy','false');
      return;
    }
    if(!d.owner_operations){
      let scoped;
      try{
        scoped=await api('/api/saas/operational-authority/stock-pools');
      }catch(error){
        if(!current() || revision!==loadRevision)return;
        if(error.status!==403){
          clearStock('Scoped inventory could not be verified. Reopen inventory to retry.');
          $('#stock-kpis').setAttribute('aria-busy','false');
          return;
        }
      }
      if(!current() || revision!==loadRevision)return;

      if(scoped && !Array.isArray(scoped.items)){
        clearStock('Scoped inventory response could not be verified.');
        $('#stock-kpis').setAttribute('aria-busy','false');
        return;
      }

      const granted=(scoped?.items || []).map(pool=>({
        id:pool.id,
        name:pool.name,
        unit:pool.unit,
        location:{id:pool.site_id,label:pool.site_label},
        available_atoms:pool.available_atoms,
        reconciliation_required:pool.reconciliation_required,
        scoped_read:true,
        status:pool.reconciliation_required || pool.available_atoms==null
          ? 'reconciliation_required'
          : pool.available_atoms==='0'?'out':'available'
      }));

      const existing=new Set(d.items.map(item=>item.id));
      d={
        ...d,
        items:[...d.items,...granted.filter(item=>!existing.has(item.id))],
        scoped_limit_reached:granted.length>=200
      };
    }

    stockData=d;
    items=d.items;const s=d.summary;
    $('#stock-new').disabled=!d.owner_operations;
    $('#stock-load-status').textContent=d.owner_operations
      ? 'Inventory overview'
      : 'Limited inventory view. Management actions are restricted.';
    $('#stock-kpis').setAttribute('aria-busy','false');
    $('#stock-kpis').replaceChildren(
      ...[['Items tracked',String(items.length),d.owner_operations?'Products you keep':'Accessible inventory records'],['Recorded stock value','Unavailable',
        s.valuation_status==='restricted'
          ? 'Financial permission required'
          : s.valuation_status==='review_required'
          ? 'Stock reconciliation required'
          : 'Currency verification required'],['Running low',String(items.filter(i=>['low','out'].includes(i.status)).length),
        `${items.filter(i=>i.status==='out').length} out of stock in catalogue`],['Needs reconciliation',
        String(items.filter(item=>item.status==='reconciliation_required').length),
        'Physical stock review']]
        .map(([l,v,sub],i)=>el('article',{class:'panel finance-kpi'+(i===2&&s.low+s.out?' fin-warn':'')},el('small',{text:l}),el('strong',{text:v}),el('span',{text:sub}))));
    const reorder=Array.isArray(d.reorder)?d.reorder:[];
    const mostUsed=Array.isArray(d.most_used)?d.most_used:[];
    $('#stock-reorder').replaceChildren(...(reorder.length?reorder.map(i=>el('article',{class:'row-card'},el('header',{},el('div',{},el('b',{text:i.name}),el('div',{class:'muted',text:`${i.on_hand==null?'Quantity unavailable':num(i.on_hand)+' '+i.unit+' recorded'}${i.supplier?', supplier '+i.supplier:''}`})),el('strong',{text:`Order ${num(i.suggested_order)} ${i.unit}`})))):[el('div',{class:'empty-state'},el('b',{text:'Nothing to order'}),el('span',{text:'Items appear here when they reach the reorder level you set.'}))]));
    $('#stock-top').replaceChildren(...(mostUsed.length?mostUsed.map(i=>el('article',{class:'row-card'},el('header',{},el('b',{text:i.name}),el('strong',{text:`${num(i.used_30d)} ${i.unit}`})))):[el('div',{class:'empty-state'},el('b',{text:'No usage yet'}),el('span',{text:'Record what each job used and the busiest items show here.'}))]));
    renderCatalogue();
  }

  function renderCatalogue(){
    const list=$('#stock-list');
    if(!stockData)return;
    const query=$('#stock-search').value.trim().toLocaleLowerCase();
    const filter=$('#stock-filter').value;
    const visible=items.filter(item=>{
      const text=[item.name,item.sku,item.supplier,item.location?.label]
        .filter(Boolean).join(' ').toLocaleLowerCase();
      return (!query || text.includes(query)) &&
        (filter==='all' || item.status===filter);
    });
    $('#stock-result-count').textContent=
      `${visible.length} of ${items.length} accessible items`+
      (stockData.scoped_limit_reached?' · Additional records may exist':'');
    const cards=visible.map(i=>{
      const [label,tone]=i.status==='reconciliation_required'
        ? [t('review','Reconciliation required'),'warn']
        : STATUS[i.status] || ['Review status','warn'];
      const enrolled=i.ledger_atoms!==undefined;
      const metric=(title,value)=>el('div',{class:'stock-card-metric'},
        el('span',{text:title}),el('strong',{text:value}));
      const quantities=i.scoped_read ? [
        metric('Verified available',i.reconciliation_required
          ? 'Reconciliation required'
          : counted(i.available_atoms,i.unit))
      ] : enrolled ? [
        metric('On hand',counted(i.ledger_atoms,i.unit)),
        metric('Verified available',i.reconciliation_required
          ? 'Reconciliation required'
          : counted(i.available_atoms,i.unit)),
        metric('Reserved',counted(i.held_atoms,i.unit))
      ] : [
        metric('Recorded stock',i.on_hand==null?'Unknown':num(i.on_hand)+' '+i.unit),
        metric('Availability','Not verified')
      ];
      const card=el('article',{class:'row-card signature-operation-record stock-product-card'},
        el('header',{},
          el('div',{class:'stock-product-identity'},
            el('span',{class:'stock-product-symbol','aria-hidden':'true',text:'▦'}),
            el('div',{},
              el('b',{text:i.name}),
              el('div',{class:'muted',text:i.scoped_read?'Assigned stock pool':i.sku?'SKU: '+i.sku:'No SKU recorded'})
            )
          ),
          el('span',{class:'status-pill '+tone,text:label})
        ),
        el('div',{class:'stock-product-meta'},
          el('span',{text:i.location?.label || 'No physical pool assigned'}),
          i.supplier ? el('span',{text:'Supplier: '+i.supplier}) : null
        ),
        el('div',{class:'stock-card-metrics'},...quantities),
        stockData.owner_operations ? el('div',{class:'cust-evidence stock-card-actions'},
          el('button',{class:'secondary-button compact',type:'button',text:'Update stock',onclick:()=>move(i)}),
          el('button',{class:'secondary-button compact',type:'button',text:'Edit',onclick:()=>edit(i)}),
          el('button',{class:'secondary-button compact',type:'button',text:t('operations','Stock operations'),onclick:()=>operations(i)})
        ) : el('p',{class:'muted',text:i.scoped_read?'Read-only · Exact stock-pool grant':'Read-only inventory record'})
      );
      if(!i.scoped_read){
        const history=el('button',{
          type:'button',
          class:'btn stock-history-button',
          text:'Movement history'
        });
        history.onclick=()=>movementHistory(i,history);
        card.append(history);
      }
      return card;
    });
    list.replaceChildren(
      ...(stockData.owner_operations ? [
        el('button',{class:'secondary-button stock-location-action',type:'button',
          text:'Manage stock locations',onclick:manageLocations})
      ] : []),
      ...(cards.length ? cards : [
        el('div',{class:'empty-state'},
          el('b',{text:items.length?'No matching items':'No items available'}),
          el('span',{text:items.length?'Try another search or stock status.':'No accessible inventory records to display.'})
        )
      ])
    );
  }
  $('#stock-search')?.addEventListener('input',renderCatalogue);
  $('#stock-filter')?.addEventListener('change',renderCatalogue);

  async function manageLocations() {
    if(!stockData?.owner_operations)return;
    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    const path='/api/saas/stock/locations';
    let data;
    try { data=await api(path); } catch(error) { if(current()) note(error.message,true); return; }
    if (!current() || revision!==loadRevision || !stockData?.owner_operations) return;
    if(stockDialogs().length)return;
    const dialog=el('dialog',{class:'stock-operation-dialog','aria-label':'Stock locations'},el('h2',{text:'Stock locations'}));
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
      bindForm(f);
      f.onsubmit=async e=>{
        e.preventDefault();
        if (!validForm(f) || button.disabled) return;
        button.disabled=true;
        try {
          await stockCommand(f,path,{action,...Object.fromEntries(new FormData(f))});
          dialog.close();
          if (current() && revision===loadRevision) {
            await load();
            if(current() && stockData?.owner_operations) await manageLocations();
          }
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
    if(!stockData?.owner_operations)return;
    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    const path='/api/saas/stock/items/'+encodeURIComponent(item.id)+'/operations';
    let view=null;
    try { if (item.held_atoms !== undefined) view=await api(path); } catch (error) { return note(error.message,true); }
    if(!current() || revision!==loadRevision || !stockData?.owner_operations)return;
    if(stockDialogs().length)return;
    const heading=el('h2',{text:item.name});
    const dialog=el('dialog',{class:'stock-operation-dialog','aria-label':item.name},heading);
    dialog.append(el('button',{type:'button',text:t('close','Close'),onclick:()=>dialog.close()}));
    function control(title, action, fields, revision) {
      const form=el('form',{},el('h3',{text:title}));
      for (const [name,label] of fields) form.append(el('label',{},el('span',{text:label}),el('input',{name,required:true,inputmode:'decimal'})));
      form.append(el('button',{type:'submit',class:'secondary-button',text:t('record','Record')}));
      bindForm(form);
      form.onsubmit=async event=>{
        event.preventDefault();
        if(!validForm(form))return;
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
          if(current() && revision===loadRevision)await load();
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
  async function movementHistory(item,trigger){
    if(!inventoryActive || !stockData || item.scoped_read ||
       stockDialogs().length)return;

    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    const dialog=el('dialog',{
      class:'stock-operation-dialog stock-history-dialog',
      'aria-label':'Movement history for '+item.name
    });

    const close=el('button',{
      type:'button',class:'btn',text:'Close'
    });

    close.onclick=()=>dialog.close();

    const content=el('div',{
      class:'stock-history-list',
      'aria-live':'polite',
      'aria-busy':'true'
    },el('p',{text:'Loading movement history...'}));

    dialog.append(
      el('header',{class:'stock-history-header'},
        el('div',{},
          el('small',{text:'INVENTORY ACTIVITY'}),
          el('h2',{text:item.name}),
          el('p',{class:'muted',text:'Recorded stock movements'})
        ),
        close
      ),
      content
    );

    dialog.addEventListener('close',()=>{
      dialog.remove();
      if(current() && trigger?.isConnected)trigger.focus();
    },{once:true});

    document.body.append(dialog);
    dialog.showModal();

    const valid=()=>current() && inventoryActive &&
      revision===loadRevision && dialog.open;

    try{
      const result=await api('/api/saas/stock/items/'+
        encodeURIComponent(item.id)+'/moves');

      if(!valid()){
        if(dialog.open)dialog.close();
        return;
      }

      if(!Array.isArray(result?.moves))
        throw new Error('Movement history could not be verified.');

      const kinds={
        in:'Stock received',
        use:'Materials used',
        adjust:'Stock adjustment',
        waste:'Stock written off',
        transfer_in:'Transfer received',
        transfer_out:'Transfer dispatched'
      };

      content.replaceChildren(
        el('p',{class:'muted',text:
          result.moves.length===100
            ? 'Showing the latest 100 recorded movements.'
            : result.moves.length+' recorded movements.'}),
        ...result.moves.map(m=>{
          const date=new Date(m.created_at);
          const dateLabel=Number.isFinite(date.getTime())
            ? date.toLocaleString()
            : 'Date unavailable';

          return el('article',{class:'stock-history-entry'},
            el('div',{},
              el('b',{text:kinds[m.kind] || 'Recorded movement'}),
              el('small',{text:dateLabel})
            ),
            el('strong',{text:num(m.qty)+' '+item.unit}),
            m.job_title?el('p',{text:'Job: '+m.job_title}):null,
            m.note?el('p',{text:m.note}):null
          );
        })
      );

      if(!result.moves.length)
        content.append(el('p',{text:'No movements recorded yet.'}));

    }catch(error){
      if(valid())content.replaceChildren(
        el('p',{text:'Movement history is unavailable.'})
      );
    }finally{
      if(valid())content.setAttribute('aria-busy','false');
    }
  }

  function refreshInventory(){
    if(!inventoryActive || document.hidden ||
       stockDialogs().length || Date.now()-lastRefresh<5000)return;
    void load();
  }

  window.addEventListener('focus',refreshInventory);
  document.addEventListener('visibilitychange',refreshInventory);

  function edit(i){
    if(!stockData?.owner_operations)return;
    const f=$('#stock-item-form');f.reset();f.dataset.id=i?.id||'';$('#stock-item-title').textContent=i?'Edit item':'Add item';
    if(i){f.elements.name.value=i.name;f.elements.sku.value=i.sku||'';f.elements.unit.value=i.unit;f.elements.cost.value=(i.cost_cents/100).toFixed(2);f.elements.reorder_level.value=i.reorder_level;f.elements.reorder_qty.value=i.reorder_qty;f.elements.supplier.value=i.supplier||''}
    if(stockDialogs().length)return;
    bindForm(f);
    $('#stock-item-dialog').showModal();
  }
  $('#stock-new')?.addEventListener('click',()=>edit(null));
  $('#stock-item-form')?.addEventListener('submit',async e=>{
    if(e.submitter?.value!=='save')return;e.preventDefault();
    const f=e.target,id=f.dataset.id,b=Object.fromEntries(new FormData(f));
    const button=e.submitter;
    if(!validForm(f) || button.disabled)return;
    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    button.disabled=true;
    try{
      const result=await api(id?'/api/saas/stock/items/'+encodeURIComponent(id):'/api/saas/stock/items',{
        method:id?'PATCH':'POST',body:JSON.stringify(b)
      });
      if(result?.ok!==true)throw new Error('Item save could not be verified.');
      if(current() && revision===loadRevision){
        $('#stock-item-dialog').close();
        note('Saved.');
        await load();
      }
    }catch(x){if(current())note(x.message,true)}
    finally{button.disabled=false}
  });

  async function jobOptions(){try{return (await api('/api/saas/work-orders')).jobs}catch{return []}}
  async function move(item,presetJob){
    if(!stockData?.owner_operations || stockDialogs().length)return;
    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    const f=$('#stock-move-form');f.reset();f.dataset.id=item.id;$('#stock-move-title').textContent='Update '+item.name;
    const jobs=await jobOptions();
    if(!current() || revision!==loadRevision || !stockData?.owner_operations || stockDialogs().length)return;
    bindForm(f);
    f.elements.kind.parentElement.hidden=false;
    if($('#stock-item-pick'))$('#stock-item-pick').hidden=true;
    f.elements.work_order_id.replaceChildren(el('option',{value:'',text:'Choose a job'}),...jobs.map(j=>el('option',{value:j.id,text:j.title,selected:j.id===presetJob?true:null})));
    for (const option of f.elements.kind.options) option.disabled=Boolean(item.location) && !['in','adjust'].includes(option.value);
    f.elements.kind.value=presetJob && !item.location?'use':'in';sync();$('#stock-move-dialog').showModal();
  }
  function sync(){const f=$('#stock-move-form'),k=f.elements.kind.value;$('#stock-job-field').hidden=k!=='use';$('#stock-cost-field').hidden=k!=='in';$('#stock-qty-label').textContent=k==='adjust'?'Counted quantity':'Quantity';f.elements.work_order_id.required=k==='use'}
  $('#stock-move-form')?.elements.kind.addEventListener('change',sync);
  $('#stock-move-form')?.addEventListener('submit',async e=>{
    if(e.submitter?.value!=='save')return;e.preventDefault();
    const f=e.target;
    if(!validForm(f))return;
    const current=window.SuperProUI.currentWorkspace();
    const revision=loadRevision;
    const b=Object.fromEntries(new FormData(f));
    delete b.item;
    if(b.kind!=='in')delete b.unit_cost;
    if(b.kind!=='use')delete b.work_order_id;
    for(const k of ['unit_cost','work_order_id','note'])if(!b[k])delete b[k];
    const button=e.submitter;
    if (button.disabled) return;
    button.disabled=true;
    try{
      await stockCommand(f,`/api/saas/stock/items/${encodeURIComponent(f.dataset.id)}/move`,b);
      if(current() && validForm(f)){
        $('#stock-move-dialog').close();
        note(t('recorded','Stock movement recorded.'));
        if(stockData && revision===loadRevision)await load();
      }
    }catch(x){if(current())note(x.message,true)}
    finally{button.disabled=false}
  });

  // Field staff: "Materials used" on their own job (no costs or levels shown).
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-job-stock]');if(!b || stockDialogs().length)return;
    const current=window.SuperProUI.currentWorkspace();
    let choices=[];try{choices=(await api('/api/saas/stock/choices')).items}catch{}
    if(!current() || !b.isConnected || stockDialogs().length)return;
    if(!choices.length)return note('No accessible stock items are available.',true);
    const f=$('#stock-move-form');f.reset();f.dataset.id='';$('#stock-move-title').textContent='Materials used on '+(b.dataset.jobTitle||'this job');
    const pick=el('select',{name:'item',required:true,'aria-label':'Item'},el('option',{value:'',text:'Choose an item'}),...choices.map(c=>el('option',{value:c.id,text:`${c.name} (${c.unit})`})));
    f.elements.kind.value='use';f.elements.kind.parentElement.hidden=true;
    f.elements.work_order_id.replaceChildren(el('option',{value:b.dataset.jobStock,text:b.dataset.jobTitle,selected:true}));
    let holder=$('#stock-item-pick');if(!holder){holder=el('label',{id:'stock-item-pick'},el('span',{text:'Item'}));f.insertBefore(holder,f.children[1])}holder.replaceChildren(el('span',{text:'Item'}),pick);holder.hidden=false;
    for(const option of f.elements.kind.options)option.disabled=false;
    bindForm(f,false);
    sync();$('#stock-job-field').hidden=true;$('#stock-move-dialog').showModal();
    pick.onchange=()=>{f.dataset.id=pick.value};
    $('#stock-move-dialog').addEventListener('close',()=>{f.elements.kind.parentElement.hidden=false;holder.hidden=true},{once:true});
  });
  onView('stock',{enter:()=>{
    inventoryActive=true;
    clearInterval(refreshTimer);
    refreshTimer=setInterval(refreshInventory,30000);
    return load();
  },leave:()=>{
    inventoryActive=false;
    clearInterval(refreshTimer);
    refreshTimer=null;
    ++loadRevision;
    for(const dialog of stockDialogs())dialog.close();
    clearStock('Inventory not loaded.');
  }});
})();

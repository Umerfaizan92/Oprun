// T-184: Work > Bookings > Appointments & calendar.
// One calendar for bookings, appointments, Oprun video meetings and Zoom meetings, a week at a time. New appointments
// get suggested free times, a clash check, an automatic video link for video calls, an optional customer reminder
// (shown word for word before it is approved) and a team alert before they start.
(() => {
  if (window.OprunAppointments) return;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };
  async function api(path, opt = {}) {
    const r = await fetch(path, { credentials: 'same-origin', ...opt, headers: { 'Content-Type': 'application/json', ...(window.SuperProWorkspaceContext?.headers?.() || {}), ...(opt.headers || {}) } });
    let d = {}; try { d = await r.json(); } catch { /* not JSON */ }
    if (!r.ok || d.ok === false) throw Object.assign(new Error(d.error || `The server refused this action (${r.status}).`), { status: r.status, data: d });
    return d;
  }
  const TYPE = { appointment: 'Appointment', booking: 'Booking', meeting: 'Video meeting', zoom: 'Zoom' };
  // Civil calendar dates are independent of the device timezone.
  const ymd=d=>d.toISOString().slice(0,10);

  const civilDate=key=>new Date(`${key}T12:00:00Z`);

  const addDays=(date,count)=>{
    const d=new Date(date);
    d.setUTCDate(d.getUTCDate()+count);
    return d;
  };

  const startOfWeek=d=>addDays(d,-((d.getUTCDay()+6)%7));

  const ymdTz=(d,tz)=>{
    const parts=Object.fromEntries(
      new Intl.DateTimeFormat('en-US',{
        timeZone:tz,year:'numeric',
        month:'2-digit',day:'2-digit'
      }).formatToParts(d).map(p=>[p.type,p.value])
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  };

  const civilLabel=(d,options)=>d.toLocaleDateString(
    [],{...options,timeZone:'UTC'}
  );

function zonedToUtc(date, hh, mm, tz) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
     !Number.isInteger(hh) || hh<0 || hh>23 ||
     !Number.isInteger(mm) || mm<0 || mm>59)
    throw new RangeError('Invalid local date or time.');

  const target=`${date}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:00`;
  const guess=Date.parse(target+'Z');

  if(!Number.isFinite(guess) ||
     new Date(guess).toISOString().slice(0,19)!==target)
    throw new RangeError('Invalid calendar date.');

  const formatter=new Intl.DateTimeFormat('en-US',{
    timeZone:tz,
    hourCycle:'h23',
    year:'numeric',
    month:'2-digit',
    day:'2-digit',
    hour:'2-digit',
    minute:'2-digit',
    second:'2-digit'
  });

  const wall=instant=>{
    const p=Object.fromEntries(
      formatter.formatToParts(new Date(instant))
        .map(x=>[x.type,x.value])
    );
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  };

  const offsets=new Set();

  for(let h=-36;h<=36;h+=6){
    const instant=guess+h*3600000;
    offsets.add(Date.parse(wall(instant)+'Z')-instant);
  }

  const matches=[...offsets]
    .map(offset=>guess-offset)
    .filter(instant=>wall(instant)===target);

  if(matches.length!==1)
    throw new RangeError(matches.length
      ?'Ambiguous local time. Choose another time.'
      :'This local time does not exist. Choose another time.');

  return new Date(matches[0]);
}

  function mount(host) {
    let TZ=null,week=null,customers=null;
    let loadRequest=0,formRequest=0;
    let contextRevision=0,retired=false,saving=false;
    const pendingAppointments=new Set();
    let reminderDialog=null;

    function closeReminderDialog(){
      if(!reminderDialog)return;
      const dialog=reminderDialog;
      reminderDialog=null;
      if(dialog.open)dialog.close();
      dialog.remove();
    }
    const lifecycle=new AbortController();

    const time=v=>new Date(v).toLocaleTimeString([],{
      hour:'numeric',minute:'2-digit',timeZone:TZ
    });

    const hhmmTz=d=>new Intl.DateTimeFormat('en-GB',{
      timeZone:TZ,hour:'2-digit',minute:'2-digit',
      hourCycle:'h23'
    }).format(d);

    const businessToday=()=>civilDate(ymdTz(new Date(),TZ));
    const status = el('p', { class: 'portal-note ap-status', role: 'status', 'aria-live': 'polite' });
    const say = (t, bad = false) => { status.textContent = t; status.dataset.tone = bad ? 'bad' : 'ok'; };
    const label = el('b', { class: 'ap-range' });
    const days = el('div', { class: 'ap-days' });
    const formBox = el('div', { class: 'ap-form-box', hidden: true });
    const newBtn = el('button', { type: 'button', class: 'portal-button primary', text: 'New appointment', 'aria-expanded': 'false', onclick: () => toggleForm() });
    const panel = el('section', { class: 'portal-panel ap-panel', 'aria-labelledby': 'ap-title' },
      el('div', { class: 'ap-head' }, el('div', {}, el('h2', { id: 'ap-title', text: 'Appointments & calendar' }), el('p', { class: 'ap-lede', text: 'Customer meetings, calls and site visits next to your booked work. Review customer reminders before approval and manage upcoming appointments for your team.' })), newBtn),
      formBox, status,
      el('div', { class: 'ap-nav' },
        el('button', { type: 'button', class: 'portal-button', 'aria-label': 'Previous week', text: '‹', onclick: () => { if(week){week=addDays(week,-7);load();} } }),
        label,
        el('button', { type: 'button', class: 'portal-button', 'aria-label': 'Next week', text: '›', onclick: () => { if(week){week=addDays(week,7);load();} } }),
        el('button', { type: 'button', class: 'portal-button', text: 'This week', onclick: () => { if(TZ){week=startOfWeek(businessToday());load();} } }),
        el('span', { class: 'ap-legend', 'aria-hidden': 'true' }, Object.entries(TYPE).map(([k, v]) => el('span', { class: 'ap-dot', 'data-type': k, text: v })))),
      days);
    host.append(panel);
    newBtn.disabled=true;

    const invalidate=()=>{
      contextRevision++;
      retired=true;
      closeReminderDialog();
      loadRequest++;
      formRequest++;
      TZ=null;
      week=null;
      customers=null;
      newBtn.disabled=true;
      formBox.hidden=true;
      formBox.replaceChildren();
      newBtn.setAttribute('aria-expanded','false');
      days.removeAttribute('aria-busy');
      days.replaceChildren();
      label.textContent='';
      say('');
    };

    for(const name of [
      'superpro:access-changed',
      'superpro:context-invalidated'
    ]){
      window.addEventListener(name,invalidate,{signal:lifecycle.signal});
    }

    const observer=new MutationObserver(()=>{
      if(!panel.isConnected){
        closeReminderDialog();
        lifecycle.abort();
        observer.disconnect();
      }
    });

    observer.observe(document.body,{childList:true,subtree:true});

    async function load(){
      if(retired)return;
      newBtn.disabled=true;
      const request=++loadRequest;
      const valid=()=>panel.isConnected&&request===loadRequest;

      days.setAttribute('aria-busy','true');
      days.replaceChildren(el('p',{
        class:'portal-note',
        text:'Loading your business calendar…'
      }));

      try{
        if(!TZ){
          const now=new Date();
          const from=new Date(now.getTime()-864e5);
          const to=new Date(now.getTime()+864e5);

          const config=await api(
            `/api/saas/calendar?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
          );

          if(!valid())return;

          if(typeof config.timezone!=='string'||!config.timezone)
            throw new Error('Business timezone is unavailable.');

          TZ=config.timezone;
          week=startOfWeek(businessToday());
        }

        const end=addDays(week,7);
        const last=addDays(end,-1);

        label.textContent=
          `${civilLabel(week,{day:'numeric',month:'short'})} – ${civilLabel(last,{day:'numeric',month:'short',year:'numeric'})}`;

        const from=zonedToUtc(ymd(week),0,0,TZ).toISOString();
        const to=zonedToUtc(ymd(end),0,0,TZ).toISOString();

        const d=await api(
          `/api/saas/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
        );

        if(!valid())return;

        if(d.timezone!==TZ){
          TZ=null;
          week=null;
          customers=null;
          formRequest++;
          formBox.hidden=true;
          formBox.replaceChildren();
          newBtn.setAttribute('aria-expanded','false');
          newBtn.disabled=true;
          days.replaceChildren(el('p',{
            class:'portal-note',
            text:'The business timezone has changed. Reopen Bookings to refresh the calendar.'
          }));
          say('Business timezone changed.',true);
          return;
        }

        if(!Array.isArray(d.events))
          throw new Error('Calendar records are unavailable.');

        const today=ymdTz(new Date(),TZ);

        days.replaceChildren(...Array.from({length:7},(_,i)=>{
          const day=addDays(week,i),key=ymd(day);

          const dayStart=zonedToUtc(key,0,0,TZ).getTime();
          const dayEnd=zonedToUtc(ymd(addDays(day,1)),0,0,TZ).getTime();

          const list=d.events.filter(e=>
            Date.parse(e.start)<dayEnd&&Date.parse(e.end)>dayStart
          );

          return el('div',{
            class:'ap-day'+(key===today?' ap-today':'')+
              (list.length?'':' ap-empty')
          },
            el('div',{class:'ap-date'},
              el('span',{text:civilLabel(day,{weekday:'short'})}),
              el('b',{text:String(day.getUTCDate())})
            ),
            el('div',{class:'ap-events'},
              list.length?list.map(eventCard):
                el('span',{class:'ap-free',text:'No visible events'})
            )
          );
        }));

        newBtn.disabled=false;

      }catch(e){
        if(valid()){
          days.replaceChildren(el('p',{
            class:'portal-note',
            'data-tone':'bad',
            text:e.message
          }));
        }
      }finally{
        if(valid())days.removeAttribute('aria-busy');
      }
    }

    function reviewReminder(e){
      if(retired||!panel.isConnected||
         pendingAppointments.has(e.id)||
         reminderDialog)return;

      const revision=contextRevision;
      const dialog=el('dialog',{
        class:'ap-review-dialog',
        'aria-labelledby':'ap-review-title'
      });

      reminderDialog=dialog;

      let request=0;
      let token=null;
      let expires=0;
      let busy=false;

      const valid=()=>!retired&&
        panel.isConnected&&
        contextRevision===revision&&
        reminderDialog===dialog&&dialog.open;

      const channel=el('select',{
        'aria-label':'Reminder channel'
      },
        el('option',{value:'email',text:'Email'}),
        el('option',{value:'sms',text:'SMS'})
      );

      const before=el('select',{
        'aria-label':'Reminder timing'
      },
        el('option',{value:'60',text:'1 hour before'}),
        el('option',{value:'120',text:'2 hours before'}),
        el('option',{value:'1440',text:'1 day before'}),
        el('option',{value:'2880',text:'2 days before'})
      );

      const message=el('div',{
        class:'ap-review-message',
        'aria-live':'polite',
        text:'Generate a preview to review the reminder.'
      });

      const notice=el('p',{
        class:'portal-note',
        role:'status',
        'aria-live':'polite'
      });

      const approved=el('input',{type:'checkbox'});

      const approvalRow=el('label',{
        class:'ap-review-consent'
      },approved,
        el('span',{
          text:'I approve this message, recipient and delivery timing.'
        })
      );

      const previewBtn=el('button',{
        type:'button',
        class:'portal-button',
        text:'Review message'
      });

      const submitBtn=el('button',{
        type:'button',
        class:'portal-button primary',
        text:'Approve reminder'
      });

      const cancelBtn=el('button',{
        type:'button',
        class:'portal-button',
        text:'Close'
      });

      function body(){
        return {
          remind_channel:channel.value,
          remind_before_min:Number(before.value)
        };
      }

      function update(){
        approved.disabled=busy||!token||
          Date.now()>=expires;

        submitBtn.disabled=busy||
          !token||!approved.checked||
          Date.now()>=expires;

        previewBtn.disabled=busy;
        channel.disabled=busy;
        before.disabled=busy;
        cancelBtn.disabled=busy;
      }

      function clear(){
        request++;
        token=null;
        expires=0;
        approved.checked=false;
        message.textContent=
          'Review the updated reminder before approving.';
        notice.textContent='';
        update();
      }

      channel.addEventListener('change',clear);
      before.addEventListener('change',clear);
      approved.addEventListener('change',update);

      cancelBtn.addEventListener('click',()=>{
        if(!busy)closeReminderDialog();
      });

      dialog.addEventListener('cancel',event=>{
        if(busy)event.preventDefault();
      });

      dialog.addEventListener('close',()=>{
        if(reminderDialog===dialog){
          reminderDialog=null;
          dialog.remove();
        }
      });

      previewBtn.addEventListener('click',async()=>{
        if(!valid()||busy)return;

        clear();
        const current=++request;
        busy=true;
        update();

        message.textContent='Preparing secure reminder preview…';

        try{
          const result=await api(
            `/api/saas/appointments/${encodeURIComponent(e.id)}/reminder-preview`,
            {method:'POST',body:JSON.stringify(body())}
          );

          if(!valid()||current!==request)return;

          if(typeof result.approval_token!=='string'||
             typeof result.recipient!=='string'||
             typeof result.text!=='string'||
             !Number.isFinite(Date.parse(result.expires_at)))
            throw new Error('Reminder preview is unavailable.');

          token=result.approval_token;
          expires=Date.parse(result.expires_at);

          message.replaceChildren(
            el('div',{class:'ap-review-recipient'},
              el('small',{text:'RECIPIENT'}),
              el('b',{text:result.recipient}),
              el('small',{
                text:`${result.channel.toUpperCase()} · ${result.before} minutes before`
              })
            ),
            el('b',{text:result.subject||'Appointment reminder'}),
            el('div',{
              class:'ap-review-copy',
              text:result.text
            })
          );

          notice.textContent=
            'Approval expires after 10 minutes. Review again if necessary.';

        }catch(err){
          if(valid()){
            message.textContent=err.message;
            notice.dataset.tone='bad';
          }
        }finally{
          busy=false;
          if(valid())update();
        }
      });

      submitBtn.addEventListener('click',async()=>{
        if(!valid()||busy||!approved.checked||
           !token||Date.now()>=expires){
          if(valid()){
            clear();
            notice.textContent='Generate a fresh preview.';
          }
          return;
        }

        const payload={
          ...body(),
          approve_reminder:true,
          reminder_approval_token:token
        };

        busy=true;
        pendingAppointments.add(e.id);
        update();

        try{
          await api(
            `/api/saas/appointments/${encodeURIComponent(e.id)}/reminder-approve`,
            {method:'POST',body:JSON.stringify(payload)}
          );

          if(!valid())return;

          closeReminderDialog();
          say('Customer reminder approved.');
          await load();

        }catch(err){
          if(valid()){
            clear();
            notice.textContent=err.message;
            notice.dataset.tone='bad';
          }
        }finally{
          pendingAppointments.delete(e.id);
          busy=false;
          if(valid())update();
        }
      });

      dialog.append(
        el('div',{class:'ap-review-head'},
          el('span',{class:'ap-review-eyebrow',
            text:'CUSTOMER COMMUNICATION'}),
          el('h2',{id:'ap-review-title',
            text:'Review appointment reminder'}),
          el('p',{text:e.title})
        ),
        el('div',{class:'ap-review-fields'},
          el('label',{},
            el('span',{text:'Delivery channel'}),channel),
          el('label',{},
            el('span',{text:'Reminder timing'}),before)
        ),
        previewBtn,
        message,
        approvalRow,
        notice,
        el('div',{class:'ap-review-actions'},
          cancelBtn,submitBtn)
      );

      panel.append(dialog);
      dialog.showModal();
      update();
      previewBtn.focus();
    }

    function eventCard(e) {
      const acts = [];
      if (e.link) acts.push(el('a', { class: 'ap-act', href: e.link, target: '_blank', rel: 'noopener noreferrer', text: e.type === 'zoom' ? 'Open Zoom' : 'Join' }));
      if(e.type==='appointment'&&e.status==='scheduled'){
        if(e.reminder==='approval_required'&&
           Date.parse(e.start)>Date.now()){
          acts.push(el('button',{
            type:'button',
            class:'ap-act ap-review-trigger',
            text:'Review reminder',
            'aria-label':`Review reminder for ${e.title}`,
            onclick:()=>reviewReminder(e)
          }));
        }

        acts.push(el('button', { type: 'button', class: 'ap-act', text: 'Done', 'aria-label': `Mark ${e.title} done`, onclick: () => patch(e, { status: 'done' }, 'Marked as done.') }));
        acts.push(el('button', { type: 'button', class: 'ap-act', text: 'Cancel', 'aria-label': `Cancel ${e.title}`, onclick: () => { if (confirm(`Cancel "${e.title}"?${e.link ? ' The video link stops working.' : ''}`)) patch(e, { status: 'cancelled' }, 'Appointment cancelled.'); } }));
      }
      if (e.type === 'booking') acts.push(el('a', { class: 'ap-act', href: '#work/bookings', text: 'Open' }));
      const meta = [e.kind_label, e.who, e.location].filter(Boolean).join(' · ');
      return el('article', { class: 'ap-event', 'data-type': e.type, 'data-status': e.status },
        el('div', { class: 'ap-when' }, el('b', { text: time(e.start) }), el('small', { text: time(e.end) })),
        el('div', { class: 'ap-what' }, el('span', { class: 'ap-tag', text: TYPE[e.type] }), el('b', { text: e.title }), meta ? el('small', { text: meta }) : null,
          e.type === 'appointment' && e.reminder !== 'off' ? el('small', { class: 'ap-rem', 'data-state': e.reminder, text: e.reminder === 'delivery_uncertain' ? 'Delivery unconfirmed - review required' : e.reminder === 'approval_required' ? 'Reminder needs fresh approval' : e.reminder === 'simulated' ? 'Reminder simulated - no message sent' : e.reminder === 'sent' ? 'Reminder submitted' : e.reminder === 'failed' ? `Reminder not sent: ${e.reminder_error || ''}` : 'Reminder scheduled' }) : null,
          e.status === 'done' ? el('small', { class: 'ap-rem', 'data-state': 'sent', text: 'Done' }) : null),
        acts.length ? el('div', { class: 'ap-acts' }, acts) : null);
    }
    async function patch(e,body,msg){
      if(retired||!panel.isConnected||pendingAppointments.has(e.id))return;

      const revision=contextRevision;
      const valid=()=>!retired&&panel.isConnected&&revision===contextRevision;

      pendingAppointments.add(e.id);

      const buttons=[...days.querySelectorAll('button')];
      buttons.forEach(b=>b.disabled=true);

      try{
        const result=await api(`/api/saas/appointments/${encodeURIComponent(e.id)}`,{
          method:'PATCH',body:JSON.stringify(body)
        });

        if(!valid())return;
        say(result.reminderApprovalInvalidated
          ?msg+' Customer reminder approval is no longer valid.'
          :msg);
        await load();

      }catch(err){
        if(valid())say(err.message,true);
      }finally{
        pendingAppointments.delete(e.id);
        if(valid())buttons.forEach(b=>b.disabled=false);
      }
    }

    async function toggleForm() {
      if(retired||saving||!TZ)return;
      const open = formBox.hidden; formBox.hidden = !open; newBtn.setAttribute('aria-expanded', String(open));
      const request=++formRequest;
      if(!open||!TZ)return;

      formBox.replaceChildren(el('p',{
        class:'portal-note',text:'Loading appointment form…'
      }));

      if(!customers){
        let records;
        try{
          records=(await api('/api/saas/customers')).customers||[];
        }catch{
          records=[];
        }

        if(request!==formRequest||formBox.hidden||!panel.isConnected)return;
        customers=records;
      }

      if(request!==formRequest||formBox.hidden||!panel.isConnected)return;

      formBox.replaceChildren(buildForm());
      formBox.querySelector('input,select')?.focus();
    }
    function buildForm() {
      const f=el('form',{class:'portal-form ap-form'});
      const revision=contextRevision;
      const request=formRequest;
      const formTimezone=TZ;
      const valid=()=>!retired&&panel.isConnected&&f.isConnected&&
        !formBox.hidden&&revision===contextRevision&&
        request===formRequest&&formTimezone===TZ;

      let slotRequest=0,previewRequest=0;
      let reviewedKey=null;
      const field = (label, input, extra) => el('label', { class: 'ap-field' + (extra ? ' ' + extra : '') }, el('span', { text: label }), input);
      const cust = el('select', { name: 'customer_id' }, el('option', { value: '', text: 'Someone new' }), customers.map((c) => el('option', { value: c.id, text: c.name + (c.phone ? ` · ${c.phone}` : '') })));
      const newWho = el('div', { class: 'ap-new-who' }, field('Name', el('input', { name: 'contact_name', maxlength: 160 })), field('Email', el('input', { name: 'contact_email', type: 'email', maxlength: 200 })), field('Mobile', el('input', { name: 'contact_phone', type: 'tel', maxlength: 40 })));
      cust.addEventListener('change', () => { newWho.hidden = Boolean(cust.value); preview(); });
      const kind = el('select', { name: 'kind' }, el('option', { value: 'in_person', text: 'In person' }), el('option', { value: 'phone', text: 'Phone call' }), el('option', { value: 'video', text: 'Video call (link made for you)' }));
      const tomorrow=addDays(businessToday(),1);
      const date = el('input', { name: 'date', type: 'date', required: true, value: ymd(tomorrow) });
      const timeIn = el('input', { name: 'time', type: 'time', required: true, step: 900 });
      const dur = el('select', { name: 'duration_min' }, [15, 30, 45, 60, 90, 120].map((m) => el('option', { value: m, text: m < 60 ? `${m} min` : `${m / 60} hour${m > 60 ? 's' : ''}`, selected: m === 30 || null })));
      const slots = el('div', { class: 'ap-slots', role: 'group', 'aria-label': 'Suggested times' });
      const suggest=async()=>{
        const request=++slotRequest;
        const selectedDate=date.value;
        const duration=dur.value;

        const current=()=>valid()&&request===slotRequest&&
          selectedDate===date.value&&duration===dur.value;

        slots.replaceChildren(el('small',{text:'Checking suggested times…'}));

        try{
          const r=await api(
            `/api/saas/appointments/slots?date=${encodeURIComponent(selectedDate)}&duration=${encodeURIComponent(duration)}`
          );

          if(!current())return;

          if(!Array.isArray(r.slots))
            throw new Error('Suggested times are unavailable.');

          slots.replaceChildren(...(
            r.slots.length
            ?[
              el('small',{text:'Suggested times — checked again when saving:'}),
              ...r.slots.map(s=>el('button',{
                type:'button',
                class:'ap-slot',
                text:s.label,
                'aria-pressed':'false',
                onclick:e=>{
                  if(!current()||saving)return;
                  timeIn.value=hhmmTz(new Date(s.start));
                  slots.querySelectorAll('.ap-slot').forEach(b=>
                    b.setAttribute('aria-pressed',String(b===e.currentTarget))
                  );
                  preview();
                }
              }))
            ]
            :[el('small',{text:r.note||'No suggested times available.'})]
          ));

        }catch(e){
          if(current())slots.replaceChildren(el('small',{text:e.message}));
        }
      };

      date.addEventListener('change',()=>{
        timeIn.value='';
        suggest();
        preview();
      });

      dur.addEventListener('change',suggest);

      const loc = field('Address or place', el('input', { name: 'location', maxlength: 300 }), 'ap-loc');
      kind.addEventListener('change', () => { loc.hidden = kind.value !== 'in_person'; preview(); });
      const remind = el('input', { type: 'checkbox', name: 'remind_customer' });
      const chan = el('select', { name: 'remind_channel', 'aria-label': 'Send the reminder by' }, el('option', { value: 'sms', text: 'SMS' }), el('option', { value: 'email', text: 'Email' }));
      const before = el('select', { name: 'remind_before_min', 'aria-label': 'When to send the reminder' }, el('option', { value: 1440, text: 'the day before' }), el('option', { value: 2880, text: '2 days before' }), el('option', { value: 120, text: '2 hours before' }), el('option', { value: 60, text: '1 hour before' }));
      const previewBox = el('blockquote', { class: 'ap-preview', hidden: true });
      const staff = el('select', { name: 'staff_before_min' }, el('option', { value: 30, text: '30 minutes before' }), el('option', { value: 15, text: '15 minutes before' }), el('option', { value: 60, text: '1 hour before' }), el('option', { value: 0, text: 'No alert' }));
      const startIso=()=>{
        if(!date.value||!timeIn.value||!TZ)return null;
        const [h,m]=timeIn.value.split(':').map(Number);
        try{
          return zonedToUtc(date.value,h,m,TZ).toISOString();
        }catch{
          return null;
        }
      };
      const approval=el('input',{
        type:'checkbox',
        name:'approve_reminder',
        disabled:true
      });

      const approvalRow=el('label',{
        class:'ap-check ap-approval',
        hidden:true
      },approval,' I have reviewed and approve this reminder.');

      const submit=el('button',{
        type:'submit',
        class:'portal-button primary',
        text:'Save appointment'
      });

      let approvalToken=null;
      let approvalExpires=0;

      const previewBody=()=>{
        const body={
          title:f.elements.title.value.trim(),
          kind:kind.value,
          starts_at:startIso(),
          duration_min:Number(dur.value),
          remind_customer:true,
          remind_channel:chan.value,
          remind_before_min:Number(before.value)
        };

        if(cust.value)body.customer_id=cust.value;
        else for(const k of [
          'contact_name','contact_email','contact_phone'
        ]){
          const value=f.elements[k].value.trim();
          if(value)body[k]=value;
        }

        if(kind.value==='in_person'&&
           f.elements.location.value.trim())
          body.location=f.elements.location.value.trim();

        return body;
      };

      const reminderKey=()=>JSON.stringify({
        message:previewBody(),
        customer:cust.value,
        name:f.elements.contact_name.value,
        email:f.elements.contact_email.value,
        phone:f.elements.contact_phone.value,
        channel:chan.value,
        before:before.value,
        duration:dur.value
      });

      const updateSubmit=()=>{
        submit.disabled=saving||
          (remind.checked&&(
            !approval.checked||
            !approvalToken||
            Date.now()>=approvalExpires||
            reviewedKey!==reminderKey()
          ));
      };

      approval.addEventListener('change',updateSubmit);

      let pendingPreviewKey=null;

      const hasCurrentPreview=()=>(
        remind.checked&&
        approvalToken&&
        Date.now()<approvalExpires&&
        reviewedKey===reminderKey()
      );

      async function preview(){
        clearTimeout(previewTimer);

        if(hasCurrentPreview()){
          updateSubmit();
          return;
        }

        if(remind.checked&&
           pendingPreviewKey===reminderKey())return;

        const request=++previewRequest;
        pendingPreviewKey=null;

        approvalToken=null;
        approvalExpires=0;
        reviewedKey=null;
        approval.checked=false;
        approval.disabled=true;
        approvalRow.hidden=!remind.checked;
        previewBox.hidden=!remind.checked;
        previewBox.textContent='';
        updateSubmit();

        if(!remind.checked)return;

        const body=previewBody();

        if(!body.starts_at){
          previewBox.textContent='Choose a valid business-local date and time.';
          return;
        }

        const key=reminderKey();
        pendingPreviewKey=key;
        previewBox.textContent='Preparing reminder preview…';

        const current=()=>valid()&&request===previewRequest&&
          remind.checked&&key===reminderKey();

        try{
          const r=await api('/api/saas/appointments/preview',{
            method:'POST',body:JSON.stringify(body)
          });

          if(!current())return;

          if(typeof r.text!=='string'||!r.text.trim())
            throw new Error('Reminder preview is unavailable.');

          if(typeof r.approval_token!=='string'||
             typeof r.recipient!=='string'||
             !Number.isFinite(Date.parse(r.expires_at)))
            throw new Error('Reminder approval is unavailable.');

          approvalToken=r.approval_token;
          approvalExpires=Date.parse(r.expires_at);

          if(r.channel==='email'&&(
            typeof r.subject!=='string'||!r.subject.trim()
          )){
            approvalToken=null;
            approvalExpires=0;
            throw new Error('Reminder subject is unavailable.');
          }

          previewBox.textContent=
            `Recipient: ${r.recipient} · ${r.channel.toUpperCase()}\n`+
            (r.channel==='email'?`Subject: ${r.subject}\n`:'')+
            `Reminder: ${r.before} minutes before\n\n`+
            r.text+
            (r.channel==='email'
              ?'\n\nThe email includes standard business branding.'
              :'');

          previewBox.style.whiteSpace='pre-wrap';

          reviewedKey=key;
          approval.disabled=false;
          updateSubmit();

        }catch(e){
          if(current()){
            previewBox.textContent=e.message;
            updateSubmit();
          }
        }finally{
          if(request===previewRequest){
            pendingPreviewKey=null;
          }
        }
      }

      let previewTimer;

      const schedulePreview=()=>{
        clearTimeout(previewTimer);

        if(hasCurrentPreview()){
          updateSubmit();
          return;
        }

        if(remind.checked&&
           pendingPreviewKey===reminderKey())return;

        previewRequest++;
        pendingPreviewKey=null;
        approvalToken=null;
        approvalExpires=0;
        approvalRow.hidden=!remind.checked;
        previewBox.hidden=!remind.checked;
        reviewedKey=null;
        approval.checked=false;
        approval.disabled=true;
        previewBox.textContent='';
        updateSubmit();

        if(remind.checked){
          previewTimer=setTimeout(()=>{
            if(valid())preview();
          },250);
        }
      };

      f.append(
        el('div', { class: 'ap-grid' }, field('Who', cust), field('What it is for', el('input', { name: 'title', required: true, minlength: 2, maxlength: 200, placeholder: 'For example: quote review' })), field('Type', kind)),
        newWho,
        el('div', { class: 'ap-grid' }, field('Date', date), field(TZ ? `Time (${TZ.split('/').pop().replace(/_/g, ' ')} time)` : 'Time', timeIn), field('Length', dur)),
        slots, loc,
        field('Notes (optional)', el('textarea', { name: 'notes', rows: 2, maxlength: 2000 }), 'ap-wide'),
        el('div', { class: 'ap-remind' }, el('label', { class: 'ap-check' }, remind, ' Send the customer a reminder by '), chan, before),
        previewBox,approvalRow,
        el('div', { class: 'ap-grid' }, field('Alert my team', staff)),
        el('p', { class: 'ap-hint', text: 'Review and approve the reminder before saving. Video links are generated when the appointment is created. Delivery depends on your configured business messaging connection.' }),
        el('div', { class: 'ap-actions' }, submit, el('button', { type: 'button', class: 'portal-button', text: 'Cancel', onclick: () => toggleForm() })));
      async function save(){
        if(!valid()||saving)return;

        const v=new FormData(f);
        const body={
          title:String(v.get('title')||'').trim(),
          kind:kind.value,
          starts_at:startIso(),
          duration_min:Number(dur.value),
          remind_customer:remind.checked,
          staff_before_min:Number(staff.value)
        };

        if(body.title.length<2||!body.starts_at){
          say('Enter a title and a valid business-local date and time.',true);
          return;
        }

        if(remind.checked&&(
          !approval.checked||
          !approvalToken||
          Date.now()>=approvalExpires||
          reviewedKey!==reminderKey()
        )){
          say('Review and approve the current reminder before saving.',true);
          return;
        }

        if(cust.value)body.customer_id=cust.value;
        else for(const k of ['contact_name','contact_email','contact_phone']){
          if(String(v.get(k)||'').trim())body[k]=String(v.get(k)).trim();
        }

        if(remind.checked){
          body.remind_channel=chan.value;
          body.remind_before_min=Number(before.value);
          body.approve_reminder=true;
          body.reminder_approval_token=approvalToken;
        }

        if(kind.value==='in_person'&&v.get('location'))
          body.location=String(v.get('location')).trim();

        if(v.get('notes'))body.notes=String(v.get('notes')).trim();

        saving=true;
        newBtn.disabled=true;

        const controls=[...f.elements].map(x=>[x,x.disabled]);
        controls.forEach(([x])=>x.disabled=true);
        f.setAttribute('aria-busy','true');

        const send=payload=>api('/api/saas/appointments',{
          method:'POST',body:JSON.stringify(payload)
        });

        try{
          let r;

          try{
            r=await send(body);
          }catch(e){
            if(!valid())return;

            if(e.status!==409||!e.data?.conflicts)throw e;

            if(!confirm(`${e.message} Book it anyway?`))return;

            if(!valid())return;

            r=await send({...body,allow_overlap:true});
          }

          if(!valid())return;

          const appointment=r.appointment;

          say(`Saved: ${appointment.title}, ${new Date(appointment.start).toLocaleString([],{
            weekday:'short',day:'numeric',month:'short',
            hour:'numeric',minute:'2-digit',timeZone:TZ
          })}.`);

          formRequest++;
          formBox.hidden=true;
          formBox.replaceChildren();
          newBtn.setAttribute('aria-expanded','false');

          week=startOfWeek(civilDate(ymdTz(new Date(appointment.start),TZ)));
          await load();

        }catch(e){
          if(valid())say(e.message,true);
        }finally{
          saving=false;

          if(valid()){
            controls.forEach(([x,disabled])=>x.disabled=disabled);
            f.removeAttribute('aria-busy');
            updateSubmit();
          }

          if(!retired&&panel.isConnected&&TZ)newBtn.disabled=false;
        }
      }

      f.addEventListener('submit',e=>{
        e.preventDefault();
        save();
      });

      f.addEventListener('input',e=>{
        if(e.target!==approval)schedulePreview();
      });

      f.addEventListener('change',e=>{
        if(e.target!==approval)schedulePreview();
      });

      queueMicrotask(()=>{
        if(valid()){
          suggest();
          updateSubmit();
        }
      });

      loc.hidden=false;
      return f;
    }
    load();
  }
  window.OprunAppointments = { mount };
})();

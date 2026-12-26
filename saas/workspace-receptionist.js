// AI Receptionist: one self-service section for every subscriber (D-R12, T-142).
// Replaces the old placeholder screens "AI Receptionist" (draft only), "Phone Numbers" and "Calls & SMS".
// 1. Your number: the business uses its OWN Telnyx account. It buys or ports the number and pays Telnyx directly
//    (links below); Oprun only connects it. Keys are sent once over HTTPS, stored encrypted, never shown again.
// 2. What callers hear: greeting, services and facts, opening hours, time zone (existing receptionist profile API).
// 3. Call handling: answer mode, transfer/emergency number, voicemail and call history (TR-60: the former Call
//    Handling page renders inside this step; its address opens it).
// 4. Alerts: who is told about each call. 5. Test it.
// Nothing here claims success unless the server confirmed it.
(() => {
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  };
  const api = async (path, opt = {}) => {
    const r = await fetch(path, { credentials: 'same-origin', ...opt, headers: { 'Content-Type': 'application/json', ...(window.SuperProWorkspaceContext?.headers?.() || {}), ...(opt.headers || {}) } });
    let d = {}; try { d = await r.json(); } catch { /* not JSON */ }
    if (!r.ok || d.ok === false) throw new Error(d.error || `The server refused this action (${r.status}).`);
    return d;
  };
  let n = 0; const fid = () => `rx-${++n}`;
  const field = (label, input, hint) => { input.id ||= fid(); return el('div', { class: 'cx-field' }, el('label', { for: input.id, text: label }), input, hint ? el('small', { text: hint }) : null); };
  const card = (num, title, ...kids) => el('section', { class: 'portal-panel cx-panel rx-step' }, el('h2', {}, el('span', { class: 'rx-num', 'aria-hidden': 'true', text: String(num) }), ' ', title), ...kids);
  const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'cx-linkbtn', text });
  const when = (v) => (v ? new Date(v).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const STATUS = { unavailable:'Unavailable', not_connected: 'Not connected', connecting: 'Connecting…', needs_attention: 'Needs attention', connected: 'Connected', disconnected: 'Disconnected' };
  const role = () => window.GDS_SESSION?.user?.role || window.GDS_SESSION?.membership?.role || '';

  function shell(id, title, copy) {
    let s = document.getElementById(id + '-view');
    if (!s) { s = el('section', { class: 'view', id: id + '-view', hidden: true }); (document.querySelector('.content-wrap') || document.body).append(s); }
    s.replaceChildren(el('div', { class: 'page-heading' }, el('div', {}, el('h1', { text: title }), el('p', { text: copy }))), el('p', { class: 'portal-note pl-status', role: 'status', 'aria-live': 'polite', 'data-rx-status': '' }));
    return s;
  }
  const say = (s, text, bad = false) => { const p = s.querySelector('[data-rx-status]'); if (p) { p.textContent = text; p.dataset.tone = bad ? 'bad' : 'good'; } if (!bad) window.SPMotion?.toast?.(text); };
  const busy = async (s, btn, fn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) { say(s, e.message, true); } finally { if (btn) btn.disabled = false; } };

  let generation = 0;
  const invalidate = () => {
    generation++;
    document.getElementById('receptionist-view')?.replaceChildren();
  };
  window.addEventListener('superpro:context-invalidated', invalidate);
  window.addEventListener('superpro:access-changed', invalidate);
  async function render(startAt = null) {
    const ticket = ++generation;
    const s = shell('receptionist', 'AI Receptionist', 'Manage your business line, caller experience and handovers.');
    const body = el('div', { class: 'rx-body' }, el('p', { class: 'pl-meta', text: 'Loading…' }));
    s.append(body);
    const owner = role() === 'owner';
    const [tx, profile, voice, rx] = await Promise.all([
      api('/api/saas/receptionist/telnyx').then((d) => d.telnyx).catch(()=>({status:'unavailable',links:{}})),
      owner ? api('/api/saas/receptionist-profile').then((d) => d.profile).catch(() => null) : Promise.resolve(null),
      api('/api/saas/comms/voice').catch(() => null),
      api('/api/saas/receptionist').catch(() => null)
    ]);
    if (ticket !== generation) return;
    body.replaceChildren();
    const stat = (name,text) => el('div',{},el('small',{text:name}),el('strong',{text}));
    const phase = !rx?.enabled ? 'Unavailable' : rx.config?.status === 'paused' ? 'Paused' :
      rx.missing.length ? 'Setup incomplete' : rx.config?.status === 'live' ? 'Active in settings' : 'Ready to enable';
    s.insertBefore(el('div',{class:'rx-overview'},
      stat('Your Telnyx account',STATUS[tx.status] || 'Unavailable'),
      stat('Receptionist',phase), stat('Calls · 24 hours',rx?.today?.calls ?? '—'),
      stat('Awaiting approval',rx?.bookings_waiting ?? '—')),body);
    body.before(el('p',{class:'voice-policy',text:'Inbound AI answering, transcription and voicemail capture are unavailable under the current consent policy. Configure a human transfer or callers hear a short apology.'}));

    // ---------- 1. Your number ----------
    const L = tx.links;
    const statusLine = el('p', {}, el('b', { text: STATUS[tx.status] || tx.status }), tx.number ? ` · ${tx.number}` : '', tx.connected_at ? ` · since ${when(tx.connected_at)}` : '');
    const steps = tx.steps?.length ? el('ul', { class: 'rx-checks' }, tx.steps.map((x) => el('li', { 'data-ok': String(x.ok) }, `${x.ok ? '✓' : '✗'} ${x.detail}`))) : null;
    const problem = tx.problem ? el('p', { class: 'portal-note', 'data-tone': 'bad', text: tx.problem }) : null;
    const guide = el('details', { open: tx.status === 'not_connected' || null },
      el('summary', { text: 'How it works (you pay Telnyx directly)' }),
      el('ol', {},
        el('li', {}, 'Open or create your own Telnyx account. ', link(L.signup, 'Create a Telnyx account')),
        el('li', {}, 'Get a number in Telnyx: buy a new one, or move (port) your existing business number. Telnyx charges you directly; Oprun never handles number payments. ', link(L.buy_number, 'Buy a number'), ' ', link(L.port_number, 'Port my number')),
        el('li', {}, 'Copy your API key and your public key from Telnyx. ', link(L.api_keys, 'API keys'), ' ', link(L.public_key, 'Public key')),
        el('li', {}, 'Paste them below with your number and press Connect. Oprun checks the number is in your account, creates the AI assistant and voice application in your account, and points your number at your receptionist.')),
      el('p', { class: 'sx-source', text: 'To keep your existing number without porting: buy a Telnyx number, connect it here, then set call forwarding on your old phone line to that number.' }));
    const numberCard = card(1, 'Your number', statusLine, problem, steps, guide);
    if (owner) {
      const key = el('input', { type: 'password', name: 'api_key', autocomplete: 'off', required: true, minlength: '20', maxlength: '400', placeholder: 'KEY…' });
      const pub = el('input', { type: 'password', name: 'public_key', autocomplete: 'off', required: true, minlength: '40', maxlength: '100', placeholder: 'Base64 public key' });
      const num = el('input', { type: 'tel', name: 'number', autocomplete: 'off', required: true, maxlength: '20', placeholder: '+61 8 xxxx xxxx', value: tx.number || '' });
      const asst = el('input', { type: 'text', name: 'assistant_id', autocomplete: 'off', maxlength: '60', placeholder: 'Optional: assistant-…' });
      const form = el('form', { class: 'cx-form', onsubmit: (e) => { e.preventDefault(); busy(s, form.querySelector('[type=submit]'), async () => {
        const r = await api('/api/saas/receptionist/telnyx/connect', { method: 'POST', body: JSON.stringify({ api_key: key.value.trim(), public_key: pub.value.trim(), number: num.value.trim(), assistant_id: asst.value.trim() }) });
        key.value = ''; pub.value = '';
        say(s, r.telnyx.status === 'connected' ? `Connected ${r.telnyx.number}. Review routing and consent limits.` : 'Connected with one step left: see "Needs attention".', r.telnyx.status !== 'connected');
        await render();
      }); } },
        field('Telnyx API key', key, 'Stored encrypted. It is never shown again.'), field('Telnyx public key', pub, 'Used to check that each call really comes from Telnyx.'),
        field('Your number in Telnyx', num), field('AI assistant ID (optional)', asst, 'Leave blank and Oprun creates one in your Telnyx account.'),
        el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: tx.status === 'not_connected' || tx.status === 'disconnected' ? 'Connect' : 'Reconnect' })));
      numberCard.append(form);
      if (tx.status === 'connected' || tx.status === 'needs_attention') numberCard.append(el('div', { class: 'pl-actions' }, el('button', { type: 'button', class: 'portal-button', text: 'Disconnect this number', onclick: (e) => busy(s, e.target, async () => {
        if (!window.confirm('Stop sending calls on this number to Oprun? Your number and Telnyx account stay yours; nothing is released.')) return;
        await api('/api/saas/receptionist/telnyx/disconnect', { method: 'POST', body: '{}' }); say(s, 'Disconnected. Calls are no longer sent to Oprun.'); await render();
      }) })));
      numberCard.append(el('p', { class: 'sx-source record-id', text: `Your receptionist's private webhook address (filled in automatically): ${tx.webhook_url}` }));
    } else numberCard.append(el('p', { class: 'portal-note', text: 'Only the business owner can connect or change the phone number.' }));
    if (tx.status === 'unavailable') numberCard.replaceChildren(numberCard.firstChild,
      el('p',{text:'Telnyx details unavailable. Ask the business owner to check the connection or refresh to retry.'}));
    body.append(numberCard);

    // ---------- 2. What callers hear ----------
    if (owner) {
      const p = profile || {};
      const greeting = el('input', { name: 'greeting', required: true, minlength: '4', maxlength: '300', value: p.greeting || '', placeholder: 'Thanks for calling … How can I help?' });
      const knowledge = el('textarea', { name: 'knowledge', rows: '7', maxlength: '20000', placeholder: 'Services you offer, starting prices, areas you cover, address or location, parking, payment options, emergency service, what to ask every caller…' }, p.knowledge || '');
      const hours = el('input', { name: 'hours', maxlength: '1000', value: p.hours || '', placeholder: 'Mon-Fri 8:00-17:00, Sat 9-12' });
      const questions = el('textarea', { name: 'questions', rows: '4', maxlength: '4000', placeholder: 'One question per line, for example:\nIs the bull bar steel or aluminium?\nIs the vehicle drivable?' }, p.questions || '');
      const apptType = el('select', { name: 'appointment_type' }, [['on_site', 'We go to the customer (on-site job)'], ['at_business', 'The customer brings it to us'], ['phone', 'Phone appointment'], ['online', 'Online meeting']].map(([v, t]) => el('option', { value: v, text: t, selected: (p.appointment_type || 'on_site') === v || null })));
      const wa = el('input', { name: 'whatsapp_link', type: 'url', maxlength: '300', value: p.whatsapp_link || '', placeholder: 'https://wa.me/61400000000' });
      const up = el('input', { name: 'upload_link', type: 'url', maxlength: '300', value: p.upload_link || '', placeholder: 'https://yourwebsite.com.au/contact' });
      const autoLinks = el('input', { name: 'send_links_after_call', type: 'checkbox', checked: Boolean(p.send_links_after_call) || null });
      const linksMsg = el('input', { name: 'links_message', maxlength: '600', value: p.links_message || '', placeholder: 'Thanks for calling. Send us photos of the job here:' });
      const tz = el('select', { name: 'timezone' }, ['Australia/Perth', 'Australia/Darwin', 'Australia/Adelaide', 'Australia/Brisbane', 'Australia/Sydney', 'Australia/Melbourne', 'Australia/Hobart'].map((z) => el('option', { value: z, text: z.replace('Australia/', ''), selected: (p.timezone || 'Australia/Perth') === z || null })));
      const f = el('form', { class: 'cx-form', onsubmit: (e) => { e.preventDefault(); busy(s, f.querySelector('[type=submit]'), async () => {
        await api('/api/saas/receptionist-profile', { method: 'PUT', body: JSON.stringify({ greeting: greeting.value.trim(), knowledge: knowledge.value, hours: hours.value.trim(), timezone: tz.value, questions: questions.value, appointment_type: apptType.value, whatsapp_link: wa.value.trim(), upload_link: up.value.trim(), send_links_after_call: autoLinks.checked, links_message: linksMsg.value.trim(), revision: p.revision || 0 }) });
        say(s, 'Caller profile saved.'); await render();
      }); } },
        field('Greeting', greeting, 'Include your business name and identify the AI receptionist.'), field('Services, prices and business facts', knowledge, 'The receptionist only says what is written here. It never invents prices or availability.'),
        field('Opening hours', hours, 'Outside these hours transfers are skipped and messages are taken.'), field('Time zone', tz),
        field('How your appointments work', apptType, 'Decides whether the receptionist asks for the job address, a drop-off time or a call time.'),
        field('Extra questions for every caller', questions, 'Always asked as well: full name (spelled), mobile, email (spelled), address, the exact service and item (make, model, year), job details and preferred day and time.'),
        field('WhatsApp link', wa, 'Optional. Offered to callers who want to send photos or chat.'), field('Photo upload or contact form link', up, 'Optional. For example your website contact page.'),
        el('div', { class: 'cx-field' }, el('label', {}, autoLinks, ' Text these links to the caller straight after the call when they ask for them'), el('small', { text: 'Sends exactly your words below plus the links, from your connected SMS sender. Every other reply to the caller waits in Approvals.' })),
        field('Your words for that text', linksMsg),
        el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: 'Save what callers hear' })));
      body.append(card(2, 'What callers hear', f));
    } else body.append(card(2, 'What callers hear', el('p', { class: 'portal-note', text: 'Only the business owner can change the greeting, services and hours.' })));

    // ---------- 3. Call handling (TR-60: the former Call Handling page, now a step here) ----------
    const handling = el('div', { class: 'rx-call-handling' });
    body.append(card(3, 'Call handling',
      el('p', { class: 'sx-source', text: 'Set your transfer or emergency number here. Transfers happen during opening hours; the number is never read out to callers.' }),
      handling));
    if (window.SuperProComms?.mountCallHandling) window.SuperProComms.mountCallHandling(handling).catch((e) => say(s, e.message, true));
    else handling.append(el('p', { class: 'portal-note', text: 'Call settings could not load. Refresh the page.' }));

    // ---------- 4. Alerts and call review ----------
    body.append(card(4, 'Call alerts and review',
      el('p',{text:'For missed calls, review the caller in Recents and check consent before returning a call or drafting a reply.'}),
      el('div',{class:'pl-actions'},el('a',{class:'portal-button',href:'#communications/phone',text:'Open phone'}),
        el('a',{class:'portal-button',href:'#today/approvals',text:'Review approvals'}),
        el('a',{class:'portal-button',href:'#customers/jobs',text:'Schedule and assign work'})),
      rx ? el('p',{text:`Follow-ups in progress · ${rx.followups_running}`}) : null,
      el('p', {
        text: 'Eligible calls can create or update customer and enquiry records and appear in the Unified Inbox. Notifications depend on your settings and available delivery channels.'
      }),
      el('p', {
        text: 'When speaker attribution is uncertain, automatic customer and enquiry processing is withheld. Review the existing call record before taking action.'
      }),
      el('p', {
        class: 'sx-source',
        text: 'Text notifications depend on the mobile number, notification preferences and delivery availability.'
      }),
      el('div', { class: 'pl-actions' },
        el('a', {
          class: 'portal-button',
          href: '#communications/inbox',
          text: 'Open Unified Inbox'
        }))));

    // ---------- 5. Test ----------
    const calls = voice?.calls || [];

    const callHistory = !voice
      ? el('p', {
          class: 'portal-note',
          text: 'Call history is unavailable. Check your access permissions or refresh the page.'
        })
      : calls.length
        ? el('ul', { class: 'rx-calls' },
            calls.slice(0, 5).map(c => {
              const outcome = c.stage !== 'ended' ? 'In progress' : c.route === 'outgoing' && !c.answered_at ? 'Not answered' : c.voicemail
                ? 'Voicemail'
                : c.transferred_to_human
                  ? 'Transferred'
                  : c.answered_at
                    ? 'Answered'
                    : 'Missed';

              const reviewRequired =
                c.review_required === true &&
                c.review_reason === 'ambiguous_speaker_attribution';

              return el('li', {},
                el('span', {
                  text: `${when(c.started_at)} · ${c.from_number || 'Unknown caller'} · ${outcome}${c.failures?.length ? ' · problem: ' + c.failures.map(f => f.step).join(', ') : ''}`
                }),
                reviewRequired
                  ? el('div', {
                      class: 'portal-note rx-review-required',
                      'data-tone': 'bad'
                    },
                    el('strong', {
                      text: 'Review required'
                    }),
                    el('p', {
                      text: 'Speaker attribution is uncertain. Review the existing call record before taking action.'
                    }))
                  : null);
            }))
        : el('p', {
            class: 'portal-empty',
            text: 'No calls yet.'
          });

    body.append(card(5, 'Test your receptionist',
      el('p', {
        text: tx.status === 'connected' && tx.number
          ? `Call ${tx.number} from your mobile to test your configured call handling. Refresh this page after the call to check its recorded outcome. Processing and notifications depend on your configuration and available services.`
          : 'Connect your number first (step 1), then call it from your mobile.'
      }),
      callHistory,
      el('div', { class: 'pl-actions' },
        el('button', {
          type: 'button',
          class: 'portal-button',
          text: 'Refresh',
          onclick: e => busy(s, e.target, render)
        }))));
    // R-15/R-16/R-18: the live AI receptionist steps. Shown only once Oprun's voice service is switched on.

    if (rx?.enabled && ['owner', 'admin', 'manager', 'super_admin', 'director'].includes(role())) liveSteps(s, body, rx);
    stepper(body, tx, startAt);
  }

  function liveSteps(s, body, rx) {
    const ta = (attrs, value) => { const t = el('textarea', attrs); t.value = value; return t; };
    const c = rx.config || {}, put = (part, values) => api('/api/saas/receptionist/config', { method: 'PUT', body: JSON.stringify({ part, values, updated_at: c.updated_at }) });
    const reload = (msg) => render(null).then(() => { if (msg) say(document.getElementById('receptionist-view'), msg); }).catch((e) => say(s, e.message, true));
    const voices = el('select',{},el('option',{value:'',text:'Service default'}),
      rx.voices.map(v => el('option',{value:v.id,text:v.name,selected:c.voice_id === v.id})));
    const speed = el('select',{},['slower','normal','quicker'].map(v=>el('option',{value:v,text:v,selected:v === (c.voice_speed || 'normal')})));
    const sample = el('div',{'aria-live':'polite'});
    const preview = () => {
      sample.querySelector('audio')?.pause();
      const v = rx.voices.find(item=>item.id === voices.value);
      sample.replaceChildren(el('p',{text:v?.description || 'Voice preference for supported AI calls.'}),
        v?.preview ? el('audio',{controls:true,preload:'none',src:v.preview,'aria-label':'Voice sample'}) :
          el('p',{text:'Provider sample unavailable. A local device voice can demonstrate the greeting and pace.'}));
    };
    voices.onchange = preview;
    preview();
    const listen = el('button',{type:'button',class:'portal-button',text:'Preview on device',onclick:()=>{
      const synth = window.speechSynthesis;
      const voice = synth?.getVoices().find(v=>v.localService && /^en/i.test(v.lang));
      if (!voice) return say(s,'No local English voice available. Check device speech settings.',true);
      const line = new SpeechSynthesisUtterance(body.querySelector('[name=greeting]')?.value || c.greeting || 'Thanks for calling. How can I help?');
      line.voice = voice;
      line.rate = {slower:0.82,normal:1,quicker:1.18}[speed.value];
      line.onerror = () => say(s,'Device preview unavailable. Check audio settings.',true);
      synth.cancel(); synth.speak(line);
    }});
    body.querySelectorAll('.rx-step')[1].append(el('form',{class:'cx-form rx-voice',onsubmit:e=>{
      e.preventDefault();
      busy(s,e.submitter,async()=>{
        const r = await put('voice',{voice_id:voices.value || null,voice_speed:speed.value,languages:c.languages || ['en-AU']});
        c.updated_at = r.config.updated_at;
        voices.form.removeAttribute('data-rx-dirty');
        if (!body.querySelector('form[data-rx-dirty]')) return reload('Voice preference saved.');
        say(s,'Voice preference saved.');
      });
    }},el('h3',{text:'AI voice'}),field('Voice',voices),field('Speaking pace',speed),sample,
      el('div',{class:'pl-actions'},listen,el('button',{type:'submit',class:'portal-button primary',text:'Save voice'}))));
    // 6. What it knows (07): build from your records, add answers, approve.
    const know = el('div', { class: 'rx-knowledge' }, el('p', { class: 'pl-meta', text: 'Loading what your receptionist knows…' }));
    body.append(card(6, 'What your receptionist knows', know));
    api('/api/saas/receptionist/knowledge').then((k) => {
      const d = k.draft, a = k.approved;
      const faqs = ta({ rows: 6, 'aria-label': 'Questions and answers' }, (d?.facts?.faqs || a?.facts?.faqs || []).map((f) => `${f.q}\n${f.a}`).join('\n\n'));
      const reviewed = faqs.value;
      faqs.readOnly = !d;
      know.replaceChildren(
        el('p', {}, a ? `Approved version ${a.revision}, approved ${when(a.approved_at)}.` : 'Nothing approved yet: the receptionist will not use any facts until you approve them.', k.stale ? ' Your records changed since you last approved.' : ''),
        d ? el('details', { open: true }, el('summary', { text: `Draft version ${d.revision} (not live)` }), el('pre', { class: 'rx-facts', text: d.prompt_block })) : '',
        field('Common questions and your answers (question on one line, answer below, blank line between)', faqs, 'Phone numbers, emails and street addresses of other people are removed automatically.'),
        el('div', { class: 'pl-actions' },
          el('button', { type: 'button', class: 'portal-button', text: d ? 'Rebuild from my records' : 'Build from my records', onclick: (e) => busy(s, e.target, async () => { await api('/api/saas/receptionist/knowledge/build', { method: 'POST', body: '{}' }); reload('Draft built. Check it, then approve.'); }) }),
          d ? el('button', { type: 'button', class: 'portal-button', text: 'Save answers', onclick: (e) => busy(s, e.target, async () => { await api('/api/saas/receptionist/knowledge/draft', { method: 'PUT', headers:{'If-Match':d.digest}, body: JSON.stringify({ faqs: faqs.value.split(/\n\s*\n/).map((x) => { const [q, ...rest] = x.split('\n'); return { q: (q || '').trim(), a: rest.join(' ').trim() }; }).filter((x) => x.q.length >= 3) }) }); reload('Answers saved in the draft.'); }) }) : null,
          d && ['owner', 'admin', 'super_admin'].includes(role()) ? el('button', { type: 'button', class: 'portal-button primary', text: 'Approve what it knows', onclick: (e) => busy(s, e.target, async () => { if (faqs.value !== reviewed) throw new Error('Save your answers and review the draft first.'); await api(`/api/saas/receptionist/knowledge/${d.revision}/approve`, { method: 'POST', body: JSON.stringify({digest:d.digest}) }); reload('Approved knowledge saved.'); }) }) : null));
    }).catch((e) => know.replaceChildren(el('p', { class: 'portal-note', 'data-tone': 'bad', text: e.message })));
    // 7. Booking rules (02 step 4).
    const rules = c.booking_rules || { services: [] };
    // Opening hours as plain lines, e.g. "Mon-Fri 07:00-17:00" and "Sat 08:00-12:00".
    const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], cap = (d) => d[0].toUpperCase() + d.slice(1);
    const hoursText = (h) => { const out = []; let i = 0; while (i < 7) { const k = JSON.stringify(h?.[DAYS[i]] || []); let j = i; while (j < 6 && JSON.stringify(h?.[DAYS[j + 1]] || []) === k) j++; const r = JSON.parse(k); if (r.length) out.push(`${cap(DAYS[i])}${j > i ? '-' + cap(DAYS[j]) : ''} ${r.map(([a, b]) => `${a}-${b}`).join(', ')}`); i = j + 1; } return out.join('\n'); };
    const parseHours = (txt) => { const h = {}; for (const line of txt.split('\n').map((x) => x.trim()).filter(Boolean)) { const m = line.toLowerCase().match(/^([a-z]{3})(?:\s*-\s*([a-z]{3}))?\s+(.+)$/); if (!m || (m[2] && DAYS.indexOf(m[2]) < DAYS.indexOf(m[1])) || !DAYS.includes(m[1]) || (m[2] && !DAYS.includes(m[2]))) throw new Error(`Could not read "${line}". Use lines like "Mon-Fri 07:00-17:00".`); const ranges = m[3].split(',').map((x) => x.trim().match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/)).map((x) => { if (!x) throw new Error(`Could not read the times in "${line}".`); return [x[1], x[2]]; }); for (let d = DAYS.indexOf(m[1]); d <= DAYS.indexOf(m[2] || m[1]); d++) h[DAYS[d]] = ranges; } for (const d of DAYS) h[d] ||= []; return h; };
    const hours = ta({ rows: 3, 'aria-label': 'Hours callers can book' }, hoursText(rules.bookable_hours || c.hours));
    const zone = el('input',{required:true,value:c.timezone || body.querySelector('[name=timezone]')?.value || 'Australia/Perth'});
    const svc = ta({ rows: 4, 'aria-label': 'Bookable services' }, (rules.services || []).map((x) => `${x.name}, ${x.duration_min}${x.price_from_dollars !== null && x.price_from_dollars !== undefined ? ', ' + x.price_from_dollars : ''}`).join('\n'));
    const mode = el('select', { 'aria-label': 'How bookings are confirmed' }, el('option', { value: 'approve', text: 'I approve each booking (recommended)' }), el('option', { value: 'auto', text: 'Book straight into my jobs (only if my diary is always up to date)' })); mode.value = c.booking_mode || 'approve';
    const area = el('input', { 'aria-label': 'Service area', value: (rules.service_area || []).join(', ') });
    const buffer = el('input', { type: 'number', min: 0, max: 240, value: rules.buffer_min ?? 30, 'aria-label': 'Minutes between bookings' }), lead = el('input', { type: 'number', min: 0, max: 336, value: rules.lead_time_hours ?? 24, 'aria-label': 'Earliest booking in hours' }), win = el('input', { type: 'number', min: 1, max: 90, value: rules.window_days ?? 14, 'aria-label': 'Days ahead' }), crews = el('input', { type: 'number', min: 1, max: 50, value: rules.crews ?? 1, 'aria-label': 'Crews' });
    body.append(card(7, 'When callers can book', el('form', { onsubmit: (e) => { e.preventDefault(); busy(s, e.submitter, async () => {
      const services = svc.value.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0]).map(([name, dur, price]) => ({ name, duration_min: dur ? Number(dur) : 60, price_from_dollars: price === undefined || price === '' ? null : Number(price) }));
      if (services.some(x=>!Number.isFinite(x.price_from_dollars ?? 0))) throw new Error('Enter a valid service price.');

      await api('/api/saas/receptionist/config', { method: 'PUT', body: JSON.stringify({ part: 'booking', updated_at: c.updated_at, values: { timezone: zone.value.trim(), ...(rules.bookable_hours ? {bookable_hours:parseHours(hours.value)} : {hours:parseHours(hours.value)}), booking_mode: mode.value, services, buffer_min: Number(buffer.value) || 0, lead_time_hours: Number(lead.value) || 0, window_days: Number(win.value) || 14, service_area: area.value.split(',').map((x) => x.trim()).filter(Boolean), crews: Number(crews.value) || 1 } }) });
      reload('Booking rules saved.'); }); } },
      field('Services callers can book (one per line: name, minutes, optional "from" price in dollars)', svc, 'Leave empty for "no bookings on calls, take a message". The receptionist only ever says the "from" price you enter here.'),
      field('Booking time zone',zone,'Use a region and city, for example Australia/Perth.'),
      field('Opening hours (one line each, like "Mon-Fri 07:00-17:00")', hours, 'Bookings are offered inside these hours, in your time zone.'),
      field('How bookings are confirmed', mode), field('Suburbs or postcodes you cover (comma separated)', area),
      el('div', { class: 'rx-grid' }, field('Minutes between bookings', buffer), field('Earliest booking (hours ahead)', lead), field('Book up to (days ahead)', win), field('Crews', crews)),
      el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: 'Save booking rules' })))));
    // 8. Approvals and transfers (02 step 5).
    const level = el('select', { 'aria-label': 'What can go out without you checking' }, el('option', { value: 'approve_all', text: 'Check everything: every text and email waits for my OK' }), el('option', { value: 'auto_confirmations', text: "Send standard confirmations ('thanks for calling' and booking confirmations)" }), el('option', { value: 'auto_followups', text: 'Also send standard reminders' })); level.value = c.approval_level || 'approve_all';
    const when2 = el('select', { 'aria-label': 'When to transfer calls' }, el('option', { value: 'on_request', text: 'When the caller asks for a person' }), el('option', { value: 'urgent', text: 'Only urgent calls and complaints' }), el('option', { value: 'never', text: 'Never: always take a message' })); when2.value = c.transfer_when || 'on_request';
    const team = ta({ rows: 3, 'aria-label': 'Transfer list' }, (c.transfer_targets || []).map((x) => `${x.name}, ${x.number}`).join('\n'));
    body.append(card(8, 'Approvals and transfers', el('form', { onsubmit: (e) => { e.preventDefault(); busy(s, e.submitter, async () => {
      const targets = team.value.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0]).map(([name, num], i) => ({ name, ...(num && !num.startsWith('•') ? { e164: num } : {}), role: i === 0 ? 'owner' : 'team' }));
      await put('approvals', { approval_level: level.value, transfer_when: when2.value, transfer_targets: targets });
      reload('Saved.'); }); } },
      field('What can go out without you checking', level, 'Texts never go out between 8 pm and 8 am, and every text has an opt-out. Prices, promises and complaint replies always wait for you.'),
      field('When to put callers through', when2, 'Urgent escalation is for business issues. For immediate danger, direct callers to local emergency services. Subscriber lines use the single transfer number in Call handling.'),

      field('Who to try, in order (one per line: name, mobile as +614…)', team, 'Numbers are never read out to callers and show only their last three digits here.'),
      el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: 'Save approvals' })))));
    // 9. Go live.
    const live = c.status === 'live', paused = c.status === 'paused';
    const mayActivate = ['owner','admin','super_admin'].includes(role());
    body.append(card(9, 'Go live', el('p', live ? {'data-i18n':'fe05.receptionist-ready'} : {}, live ? 'Receptionist enabled in settings. Check your number and call routing before relying on it.' : paused ? 'Paused: calls follow your call handling settings.' : 'When everything above is done, switch it on.'),
      !mayActivate ? el('p',{text:'Ask an owner or administrator to enable these settings.'}) : null,
      el('ul',{class:'rx-checks'},rx.missing.map(text=>el('li',{text}))),
      rx.usage ? el('p', { class: 'pl-meta', text: `Billable calls this month: ${rx.usage.billable_calls_this_month}${rx.usage.spend_cap_cents != null ? ` · spend cap $${(rx.usage.spend_cap_cents / 100).toFixed(0)}` : ''}` }) : null,
      el('div', { class: 'pl-actions' },
        mayActivate && !live && !paused ? el('button', { type: 'button', class: 'portal-button primary', text: 'Go live', onclick: (e) => busy(s, e.target, async () => { await api('/api/saas/receptionist/go-live', { method: 'POST', body: '{}' }); reload(window.OprunLocale?.t('fe05.receptionist-ready') || 'Receptionist enabled in settings. Check your number and call routing.'); }) }) : null,
        mayActivate && live ? el('button', { type: 'button', class: 'portal-button', text: 'Pause receptionist', onclick: (e) => busy(s, e.target, async () => { await api('/api/saas/receptionist/pause', { method: 'POST', body: '{}' }); reload('Paused.'); }) }) : null,
        mayActivate && paused ? el('button', { type: 'button', class: 'portal-button primary', text: 'Resume', onclick: (e) => busy(s, e.target, async () => { await api('/api/saas/receptionist/resume', { method: 'POST', body: '{}' }); reload('Resumed in settings.'); }) }) : null)));
  }

  // T-177 (docs/product-redesign/03 §7): one step at a time instead of one long page. The five cards, their forms,
  // IDs and save buttons are unchanged; the step list lets the owner jump to any step, and the step is remembered.
  function stepper(body, tx, startAt = null) {
    const cards = [...body.querySelectorAll(':scope > .rx-step')];
    if (cards.length < 2) return;
    const key = 'oprun-rx-step:' + (window.GDS_SESSION?.organisation?.id || 'workspace');
    const read = () => { try { return Number(localStorage.getItem(key)); } catch { return NaN; } };
    const write = (v) => { try { localStorage.setItem(key, String(v)); } catch { /* private mode */ } };
    const connected = tx.status === 'connected';
    let at = Number.isInteger(startAt) && startAt >= 0 && startAt < cards.length ? startAt : Number.isInteger(read()) && read() >= 0 && read() < cards.length ? read() : (connected ? 1 : 0);
    const titles = cards.map((c) => c.querySelector('h2')?.textContent.replace(/^\s*\d+\s*/, '').trim() || '');
    const nav = el('nav', { class: 'rx-steps', 'aria-label': 'Receptionist set-up steps' });
    const list = el('ol', {});
    const buttons = titles.map((t, i) => el('button', { type: 'button', 'data-rx-step': String(i + 1), onclick: () => go(i) },
      el('span', { class: 'rx-steps-num', 'aria-hidden': 'true', text: i === 0 && connected ? '✓' : String(i + 1) }), el('span', { class: 'rx-steps-name', text: t })));
    buttons.forEach((b) => list.append(el('li', {}, b)));
    nav.append(list);
    const back = el('button', { type: 'button', class: 'secondary-button', id: 'rx-step-back', text: 'Back', onclick: () => go(at - 1) });
    const next = el('button', { type: 'button', class: 'primary-button', id: 'rx-step-next', onclick: () => {
      // Unsaved changes are saved on the way (not the Telnyx keys: connecting is its own, explicit button).
      const form = cards[at].querySelector('form[data-rx-dirty]:not(:has(input[type=password]))');
      if (form) { form.requestSubmit(); return; }
      go(at + 1);
    } });
    const foot = el('div', { class: 'rx-steps-actions' }, back, next);
    const label = () => { next.textContent = cards[at]?.querySelector('form[data-rx-dirty]:not(:has(input[type=password]))') ? 'Save changes' : 'Next: ' + (titles[at + 1] || ''); };
    cards.forEach((c) => c.addEventListener('input', (e) => { e.target.form?.setAttribute('data-rx-dirty', ''); label(); }));
    body.prepend(nav); body.append(foot);
    function go(i, scroll = true) {
      at = Math.max(0, Math.min(cards.length - 1, i)); write(at);
      cards.forEach((c, n) => { c.hidden = n !== at; });
      buttons.forEach((b, n) => { if (n === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
      back.hidden = at === 0;
      next.hidden = at === cards.length - 1;
      label();
      if (scroll) nav.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    go(at, false);
  }

  function pointer(id, title) {
    const s = shell(id, title, 'Phone numbers and calls are now set up in one place: AI Receptionist.');
    s.append(el('section', { class: 'portal-panel cx-panel' }, el('p', { text: 'Connect your own Telnyx number, set what callers hear, transfers and alerts, and test your receptionist.' }),
      el('div', { class: 'pl-actions' }, el('a', { class: 'portal-button primary', href: '#communications/receptionist', text: 'Open AI Receptionist' }))));
  }

  if (document.getElementById('workspace') || document.querySelector('.content-wrap')) {
    // Sections exist from the start so the router can show them; content loads when opened.
    shell('receptionist', 'AI Receptionist', 'Set up your own AI receptionist: your number, what callers hear, transfers and alerts.');
    shell('phone', 'Phone Numbers', 'Phone numbers and calls are now set up in AI Receptionist.');
    shell('calls', 'Calls & SMS', 'Phone numbers and calls are now set up in AI Receptionist.');
    window.addEventListener('gds:viewchange', (e) => {
      const v = e.detail?.view;
      // TR-60: the older Phone Numbers, Calls & SMS and Call Handling addresses open this page at the matching step.
      const from = window.SuperProNav?.takeRedirect?.();
      const STEP = { phone: 0, calls: 2, voiceflow: 2 };
      if (v === 'receptionist') render(from in STEP ? STEP[from] : null).catch((err) => say(document.getElementById('receptionist-view'), err.message, true));
      else if (v === 'phone') pointer('phone', 'Phone Numbers');
      else if (v === 'calls') pointer('calls', 'Calls & SMS');
    });
  }
})();

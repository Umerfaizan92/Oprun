/* TR-50: Business settings > Guided setup. One question at a time, typed or spoken, in the owner's language.
   Every answer is saved on the server straight away (src/onboarding-interview.js), so closing the browser loses
   nothing: the next visit opens at the first unanswered question. Any answer can be edited later. Nothing here
   changes the workspace; a proposal for review comes from these answers (TR-52). */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const make = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k] = v; else n.setAttribute(k, v === true ? '' : v); } n.append(...kids.flat().filter((x) => x != null && x !== false)); return n; };
  const api = async (url, opt = {}) => { const context = interviewContext; if (interviewRetired) throw new DOMException('Workspace context changed', 'AbortError'); const r = await fetch(url, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', ...(window.SuperProWorkspaceContext?.headers?.() || {}) }, ...opt }); const d = await r.json().catch(() => ({})); if (context !== interviewContext) throw new DOMException('Workspace context changed', 'AbortError'); if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { data: d, status: r.status }); return d; };
  // English fallbacks; the catalogue (saas/locale-catalog.js, ob.*) supplies other languages.
  const EN = { 'ob.title': 'Guided setup', 'ob.intro': 'Answer in your own words, by typing or speaking, in any language. Each answer is saved straight away, so you can stop and come back later.', 'ob.progress': '{n} of {total} answered', 'ob.welcomeBack': 'Welcome back. Carry on from question {n}.', 'ob.answer': 'Your answer', 'ob.speak': 'Speak', 'ob.stop': 'Stop', 'ob.listening': 'Listening… speak now', 'ob.heard': 'Heard you. Check the text, then save.', 'ob.back': 'Back', 'ob.skip': 'Skip for now', 'ob.save': 'Save answer', 'ob.saved': 'Saved', 'ob.optional': 'Optional', 'ob.edit': 'Edit', 'ob.notAnswered': 'Not answered yet', 'ob.allAnswered': 'All questions answered', 'ob.finish': 'Finish', 'ob.finished': 'Your answers are saved. Oprun will use them to propose a workspace for you to review. Nothing changes until you approve it.', 'ob.yourAnswers': 'Your answers', 'ob.voiceUnavailable': 'Voice is not available in this browser. Type your answer instead.' };
  const t = (key, values = {}) => window.OprunLocale?.t?.(key, values) || String(EN[key] || key).replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
  const locale = () => window.OprunLocale?.locale || document.documentElement.lang || 'en-AU';
  const canAnswer = () => ['owner', 'admin', 'manager', 'super_admin', 'director'].includes(window.GDS_SESSION?.user?.role);

  let data = null, step = 0, listening = false, navigationSave = Promise.resolve();
  // TR-51: a question may use country or industry wording (q.text, q.hint) and placeholders (q.vars).
  const copy = (key, values = {}) => {
    const strings = window.OprunInterviewCopy;
    const language = locale().split('-')[0];
    return (strings[language]?.[key] ?? strings.en[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
  };
  const identityLabel = identity => identity?.key
    ? copy(identity.kind === 'pack' ? 'identityPack' : 'identityActivity', { id: '\u2068' + identity.key + '\u2069' }) : '';
  const identityMessage = identity => [identityLabel(identity), copy('identityReview')].filter(Boolean).join(' ');
  const adaptiveError = error => error.data?.code === 'location_label_private' ? copy('privateLocationLabel')
    : error.data?.code === 'activity_identity_review' ? identityMessage(error.data.identity)
    : error.data?.retry_after
    ? copy('retry', { seconds: error.data.retry_after })
    : copy({ 400: 'invalid', 401: 'authority', 403: 'authority', 409: 'stale' }[error.status] ?? 'unavailable');
  const qText = (q) => t('ob.q.' + (q.text || q.key), q.vars || {});
  const hText = (q) => t('ob.h.' + (q.hint || q.text || q.key), q.vars || {});
  const accept = (d) => { data = { ...data, questions: d.questions || data.questions, context: d.context || data.context, session: d.session }; };

  function render(host) {
    const { questions, session } = data;
    const total = questions.length;
    const progress = make('div', { class: 'ob-progress signature-interview-progress' },
      make('span', { text: t('ob.progress', { n: session.answered, total }) }),
      make('progress', { max: String(total), value: String(session.answered), 'aria-label': t('ob.progress', { n: session.answered, total }) }));
    const c = data.context;
    const head = make('div', { class: 'panel-head' }, make('div', {}, make('h2', { id: 'ob-title', text: t('ob.title') }), make('p', { class: 'muted', text: t('ob.intro') }),
      c ? make('p', { class: 'muted ob-context', text: t(c.industry_guessed ? 'ob.forBusinessGuess' : 'ob.forBusiness', { industry: c.industry.code === 'custom' ? 'your business' : (/^[A-Z][a-z]/.test(c.industry.label) && !/^[A-Z][a-z]+ [A-Z]/.test(c.industry.label) ? c.industry.label[0].toLowerCase() + c.industry.label.slice(1) : c.industry.label), country: c.country.name }) }) : null));
    const body = make('div', { class: 'ob-body' });
    if (step < total) body.append(questionCard(questions[step], step, total));
    else body.append(doneCard());
    // replaceChildren() would print a null as the word "null", so empty parts are left out first.
    host.replaceChildren(...[head, progress,
      session.answered && step === session.first_unanswered && step < total && !host.dataset.greeted ? make('p', { class: 'ob-resume', role: 'status', text: t('ob.welcomeBack', { n: step + 1 }) }) : null,
      body, summary(), window.GDS_SESSION?.user?.role === 'owner' ? adaptivePanel() : null].filter(Boolean));
    host.dataset.greeted = '1';
  }

  function questionCard(q, i, total) {
    const a = data.session.answers[q.key];
    const id = 'ob-answer-' + q.key;
    const area = make('textarea', { id, name: 'answer', rows: '4', maxlength: String(q.max), required: q.required, 'aria-describedby': id + '-hint ' + id + '-status' });
    area.value = a?.value || '';
    const status = make('p', { class: 'ob-status', id: id + '-status', role: 'status', 'aria-live': 'polite' });
    let source = a?.source || 'text', heardLanguage = a?.language || null;
    area.addEventListener('input', () => { source = 'text'; });
    const voice = window.SuperProAIClient?.listen;
    const mic = make('button', { type: 'button', class: 'secondary-button ob-mic', 'aria-pressed': 'false', text: t('ob.speak'), disabled: !voice });
    mic.onclick = async () => {
      if (listening) { window.SuperProAIClient.stopListening?.(); return; }
      listening = true; mic.setAttribute('aria-pressed', 'true'); mic.textContent = t('ob.stop'); status.textContent = t('ob.listening');
      try {
        const r = await voice({ language: 'auto', manual: true, onStatus: (msg) => { if (msg) status.textContent = msg; } });
        if (r?.text) { area.value = (area.value.trim() ? area.value.trim() + ' ' : '') + r.text; source = 'voice'; heardLanguage = r.language || null; status.textContent = t('ob.heard'); area.focus(); }
      } catch (e) { status.textContent = e.message || t('ob.voiceUnavailable'); }
      finally { listening = false; mic.setAttribute('aria-pressed', 'false'); mic.textContent = t('ob.speak'); }
    };
    const form = make('form', { class: 'ob-question', 'data-question': q.key },
      make('p', { class: 'ob-step', text: `${t('ob.t.' + q.topic)} · ${i + 1} / ${total}${q.required ? '' : ' · ' + t('ob.optional')}` }),
      make('label', { for: id, class: 'ob-label', text: qText(q) }),
      make('p', { class: 'muted ob-hint', id: id + '-hint', text: hText(q) }),
      a?.state && a.state !== 'answered' ? make('p', { class: 'muted', text: copy(a.state) }) : null,
      area,
      make('p', { class: 'muted', text: copy('privacy') }),
      voice ? null : make('p', { class: 'muted', text: t('ob.voiceUnavailable') }),
      make('div', { class: 'ob-actions' },
        i > 0 ? make('button', { type: 'button', class: 'secondary-button', text: t('ob.back'), onclick: () => go(i - 1) }) : null,
        mic,
        !q.required ? make('button', { type: 'button', class: 'secondary-button', text: t('ob.skip'), onclick: () => save('skipped') }) : null,
        make('button', { type: 'button', class: 'secondary-button', text: copy('markUnknown'), onclick: () => save('unknown'), disabled: !canAnswer() }),
        make('button', { type: 'button', class: 'secondary-button', text: copy('markConflicting'), onclick: () => save('conflicting'), disabled: !canAnswer() }),
        make('button', { type: 'submit', class: 'primary-button', text: t('ob.save'), disabled: !canAnswer() })),
      status);
    let saving = false;
    async function save(state) {
      if (saving) return;
      saving = true;
      const value = state === 'answered' ? area.value.trim() : '';
      const button = form.querySelector('[type=submit]'); button.disabled = true;
      try {
        await navigationSave;
        const d = await api('/api/saas/onboarding/interview/answers/' + encodeURIComponent(q.key), { method: 'PUT', body: JSON.stringify({ value, state, source, language: heardLanguage || locale(), revision: data.session.revision }) });
        accept(d); status.textContent = t('ob.saved');
        step = d.session.step; render($('#ob-interview'));
        $('#ob-interview textarea')?.focus();
      } catch (x) { status.textContent = x.data?.code === 'interview_credential' ? copy('privacy')
        : x.data?.code === 'interview_categories' ? copy('categories') : adaptiveError(x);
        if (x.data?.session) data.session = x.data.session; button.disabled = false; }
      finally { saving = false; }
    }
    form.onsubmit = e => { e.preventDefault(); save(area.value.trim() || q.required ? 'answered' : 'skipped'); };
    return form;
  }

  function doneCard() {
    const s = data.session, done = s.status === 'answered';
    const status = make('p', { class: 'ob-status', role: 'status', 'aria-live': 'polite', text: done ? t('ob.finished') : '' });
    const finish = make('button', { type: 'button', class: 'primary-button', text: t('ob.finish'), disabled: done || !canAnswer() || s.missing_required.length > 0 });
    finish.onclick = async () => { finish.disabled = true; try { const d = await api('/api/saas/onboarding/interview/finish', { method: 'POST', body: '{}' }); accept(d); render($('#ob-interview')); } catch (x) { status.textContent = x.message; finish.disabled = false; } };
    const proposalHost = make('div', { class: 'ob-proposal', id: 'ob-proposal' });
    if (done) setTimeout(() => loadProposal(proposalHost), 0);
    return make('div', { class: 'ob-done' }, make('h3', { text: s.missing_required.length ? copy('required') : t('ob.allAnswered') }), done ? null : finish, status, proposalHost);
  }

  // ---------- TR-52: proposed workspace, applied only after the owner approves ----------
  const STAGE_EN = { enquiry: 'Enquiry', quotation: 'Quotation', booking: 'Booking', allocation: 'Allocation', execution: 'Execution', completion: 'Completion', invoice: 'Invoice', payment: 'Payment' };
  async function loadProposal(host, d = null) {
    try { d = d || await api('/api/saas/onboarding/proposal'); } catch (x) { host.replaceChildren(make('p', { class: 'muted', text: x.message })); return; }
    const p = d.proposal;
    const remake = make('button', { type: 'button', class: p ? 'secondary-button' : 'primary-button', text: t(p ? 'ob.p.remake' : 'ob.p.prepare') });
    remake.onclick = async () => { remake.disabled = true; remake.textContent = t('ob.p.working'); try { await api('/api/saas/onboarding/proposal', { method: 'POST', body: '{}' }); await loadProposal(host); } catch (x) { remake.disabled = false; remake.textContent = x.message; } };
    if (!p) return host.replaceChildren(remake);
    if (p.status === 'approved') return host.replaceChildren(applied(p));
    if (p.status === 'declined') return host.replaceChildren(make('p', { class: 'muted', text: t('ob.p.declined') }), remake);
    if (p.stale) return host.replaceChildren(make('p', { class: 'ob-resume', role: 'status', text: t('ob.p.stale') }), remake);
    host.replaceChildren(review(p, d, host), make('div', { class: 'ob-actions' }, remake));
  }

  function review(p, d, host) {
    const pr = p.proposal, form = make('form', { class: 'ob-review', 'aria-labelledby': 'ob-p-title' });
    const box = (name, value, checked, label, note) => make('label', { class: 'ob-check' }, make('input', { type: 'checkbox', name, value, checked }), make('span', {}, label, note ? make('small', { class: 'muted', text: ' · ' + note }) : null));
    const section = (title, ...kids) => make('fieldset', { class: 'ob-fieldset' }, make('legend', { text: title }), ...kids);
    form.append(make('h3', { id: 'ob-p-title', text: t('ob.p.title') }), make('p', { class: 'muted', text: t('ob.p.intro') }),
      section(t('ob.p.profile'), make('p', { text: [pr.profile.business_type, t(pr.profile.team_mode === 'solo' ? 'ob.p.teamSolo' : 'ob.p.teamTeam'), pr.profile.service_area].filter(Boolean).join(' · ') }), box('profile', '1', true, t('ob.p.profileApply'))),
      section(t('ob.p.services'), ...pr.services.map((x) => box('service', x, true, x))),
      section(t('ob.p.modules'), ...pr.modules.map((m) => box('module', m.key, m.on, m.label, m.reason === 'solo' ? t('ob.p.reasonSolo') : m.reason === 'not_for_industry' ? t('ob.p.reasonIndustry') : t('ob.p.recommended')))),
      section(t('ob.p.stages'), ...pr.stages.map((st) => { const b = box('stage', st.key, st.on, window.OprunLocale?.t?.(`wg.s.${st.key}.name`) || STAGE_EN[st.key], st.reason === 'solo' ? t('ob.p.reasonSolo') : st.reason ? t('ob.p.reasonIndustry') : null); if (st.key === 'enquiry' || st.key === 'payment') b.querySelector('input').disabled = true; return b; })),
      section(t('ob.p.templates'), ...pr.templates.map((tp) => make('div', { class: 'ob-template' }, box('template', tp.key, true, tp.title, tp.channel === 'sms' ? 'SMS' : 'Email'), make('pre', { class: 'ob-template-body', text: tp.body })))));
    const status = make('p', { class: 'ob-status', id: 'ob-p-status', role: 'status', 'aria-live': 'polite' });
    if (!d.can_approve) { form.append(make('p', { class: 'muted', text: t('ob.p.ownerOnly') })); return form; }
    form.append(section(t('ob.p.consentHeading'), make('label', { class: 'ob-check' }, make('input', { type: 'checkbox', name: 'consent', 'aria-describedby': 'ob-p-status' }), make('span', { text: d.consent.text }))),
      make('div', { class: 'ob-actions' },
        make('button', { type: 'button', class: 'secondary-button', text: t('ob.p.decline'), onclick: async () => { try { await api(`/api/saas/onboarding/proposal/${p.id}/decline`, { method: 'POST', body: '{}' }); await loadProposal(host); } catch (x) { status.textContent = x.message; } } }),
        make('button', { type: 'submit', class: 'primary-button', text: t('ob.p.approve') })), status);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.elements.consent.checked) { status.textContent = t('ob.p.needConsent'); return; }
      const all = (n) => [...form.querySelectorAll(`input[name="${n}"]`)];
      const choices = { profile: form.elements.profile.checked, services: all('service').filter((x) => x.checked).map((x) => x.value), modules: Object.fromEntries(all('module').map((x) => [x.value, x.checked])),
        stages: all('stage').filter((x) => x.checked || x.disabled).map((x) => x.value), templates: all('template').filter((x) => x.checked).map((x) => x.value) };
      const button = form.querySelector('[type=submit]'); button.disabled = true;
      try { const r = await api(`/api/saas/onboarding/proposal/${p.id}/approve`, { method: 'POST', body: JSON.stringify({ consent: true, consent_version: d.consent.version, choices }) }); setTimeout(() => location.reload(), 1500); host.replaceChildren(applied(r.proposal)); }
      catch (x) { status.textContent = x.message; button.disabled = false; }
    };
    return form;
  }

  function applied(p) {
    const when = p.decided_at ? new Date(p.decided_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    const out = make('div', { class: 'ob-applied' }, make('p', { class: 'ob-resume', role: 'status', text: t('ob.p.applied', { date: when, name: p.decided_by || '' }) }));
    api('/api/saas/workspace-templates').then((d) => { if (!d.templates.length) return;
      out.append(make('h3', { text: t('ob.p.templates') }), ...d.templates.map((tp) => { const copy = make('button', { type: 'button', class: 'secondary-button', text: t('ob.p.copy'), 'aria-label': `${t('ob.p.copy')}: ${tp.title}` });
        copy.onclick = async () => { try { await navigator.clipboard.writeText(tp.body); copy.textContent = t('ob.p.copied'); } catch { /* clipboard blocked: the text stays selectable */ } };
        return make('div', { class: 'ob-template' }, make('div', { class: 'ob-actions' }, make('b', { text: tp.title }), copy), make('pre', { class: 'ob-template-body', text: tp.body })); })); }).catch(() => {});
    return out;
  }

  const configPath = '/api/saas/workspace-configuration';

  function adaptivePanel() {
    const detail = make('details', { class: 'ob-answers' }, make('summary', { text: copy('panel') }));
    const content = make('div', { class: 'ob-body' });
    detail.append(content);
    detail.addEventListener('toggle', () => { if (detail.open && !content.hasChildNodes()) loadAdaptive(content); });
    return detail;
  }

  async function loadAdaptive(host) {
    const status = make('p', { role: 'status', 'aria-live': 'polite', text: copy('loading') });
    host.replaceChildren(status);
    const trigger = (text, callback, disabledWhen = () => false) => {
      const button = make('button', { type: 'button', class: 'secondary-button', text });
      button.onclick = async () => {
        button.disabled = true;
        try { await callback(); } catch (error) { status.textContent = adaptiveError(error); }
        finally { button.disabled = disabledWhen(); }
      };
      return button;
    };
    const list = (title, rows) => make('section', {}, make('h4', { text: title }),
      rows.length ? make('ul', {}, rows.map(item => make('li', {}, item))) : make('p', { class: 'muted', text: copy('none') }));
    try {
      const { proposal, current, approved_navigation, ai_available } = await api(configPath + '/adaptive-proposal');
      const c = proposal.composition;
      const expect = { expected_revision: current.revision, expected_context: current.context };
      const packs = Object.fromEntries(proposal.configuration.packs.map(pack => [pack.key, pack.label]));
      const moduleViews = { stock: 'stock', hiring: 'hiring', offshore: 'offshore', receptionist: 'receptionist',
        meetings: 'meetings', media: 'video', growth: 'campaignstudio', website: 'websitehub' };
      const moduleLabel = item => moduleViews[item.key] ? t('nav.page.' + moduleViews[item.key]) : item.label;
      const models = new Map(c.models.map((item, index) => [item.activity_key, { model: item.model, primary: index === 0 }]));
      const consent = make('input', { type: 'checkbox' });
      const approve = trigger(copy('approve'), async () => {
        if (!consent.checked) { status.textContent = copy('confirm'); return; }
        await api(configPath + '/adaptive-proposal/approve', { method: 'POST',
          body: JSON.stringify({ ...expect, consent: true, proposal_token: proposal.proposal_token }) });
        await loadAdaptive(host);
      });
      approve.disabled = !proposal.can_approve;
      const ai = ai_available ? trigger(copy('askAI'), async () => {
        const d = await api(configPath + '/adaptive-proposal/rank', { method: 'POST',
          body: JSON.stringify({ consent: true, proposal_token: proposal.proposal_token }) });
        const items = d.priorities.map(key => c.modules.find(item => item.key === key)).filter(Boolean).map(moduleLabel).join(', ');
        status.textContent = items ? copy(d.source === 'ai_review' ? 'ai' : 'rules', { items }) : copy('none');
      }) : null;
      const history = make('section', {}, make('h4', { text: copy('history') }));
      const loadHistory = async before => {
        const info = await api(configPath + '/revisions' + (before ? '?before=' + encodeURIComponent(before) : ''));
        for (const row of info.revisions) {
          const controls = make('div', { class: 'ob-actions' });
          const note = make('p', { class: 'muted' });
          controls.append(trigger(copy('view', { n: row.revision }), async () => {
            const version = await api(configPath + '/revisions/' + row.revision);
            const labels = version.configuration.activities.map(item => item.label);
            const modules = version.metadata.composition?.modules.map(moduleLabel) || [];
            note.textContent = copy('detail', { activities: labels.join(', ') || copy('none'), modules: modules.join(', ') || copy('none') });
          }));
          if (row.revision < current.revision) {
            const confirm = make('input', { type: 'checkbox' });
            controls.append(make('label', { class: 'ob-check' }, confirm, copy('confirmRollback', { n: row.revision })),
              trigger(copy('rollback'), async () => {
                if (!confirm.checked) { status.textContent = copy('selectRollback'); return; }
                await api(configPath + '/rollback', { method: 'POST', body: JSON.stringify({ ...expect, target_revision: row.revision }) });
                await loadAdaptive(host);
              }));
          }
          history.append(make('div', { class: 'ob-template' }, make('p', { text: copy('revision', { n: row.revision }) +
            ' · ' + new Date(row.approved_at).toLocaleString(locale()) + (row.restored_from ? ' · ' + copy('restored', { n: row.restored_from }) : '') }), controls, note));
        }
        if (info.next_before) {
          const more = trigger(copy('older'), async () => { await loadHistory(info.next_before); more.remove(); });
          history.append(more);
        }
        if (!current.revision) history.append(make('p', { class: 'muted', text: copy('emptyHistory') }));
      };
      if (proposal.identity_review) {
        status.replaceChildren(make('span', { text: copy('identityReview') }),
          proposal.identity && make('span', { text: ' ' + identityLabel(proposal.identity) }));
      } else {
        status.textContent = current.revision ? copy('current', { n: current.revision }) : copy('currentEmpty');
      }
      const [registered, ...operating] = c.jurisdictions;
      const jurisdictionLabel = item => ([item.country, item.region].filter(Boolean).join('-') || copy('unknown')) + ' · ' + copy(item.status);
      host.replaceChildren(status,
        list(copy('activities'), proposal.changes.map(item => {
          const model = models.get(item.key);
          const declaration = proposal.configuration.activities.find(activity => activity.key === item.key)?.operating_context?.declaration;
          const activityName = model ? [model.primary && copy('primary'), item.label, copy(model.model)].filter(Boolean).join(' · ') : item.label;
          return make('div', {},
            model && make('div', { text: [copy('recommendedActivity'), !model.primary && copy('secondary')].filter(Boolean).join(' · ') }),
            make('span', { dir: 'auto', text: activityName }),
            make('small', { class: 'muted', text: ' · ' + copy(item.status) }),
            declaration && make('div', { text: [copy('declaredActivity'), copy(declaration.role), copy(declaration.model)].join(' · ') }));
        })),
        make('p', { text: copy('recommendationBoundary') }),
        list(copy('registeredLocation'), [jurisdictionLabel(registered)]),
        list(copy('jurisdictions'), operating.map(jurisdictionLabel)),
        list(copy('modules'), c.modules.map(item => moduleLabel(item) + ' · ' + item.recommended_for.map(key => packs[key]).join(', ') +
          (item.mixed ? ' · ' + copy('mixed') : ''))),
        list(copy('workflows'), c.workflows.map(item => copy(item.model) + ' · ' + item.stages.map(stage => t('wg.s.' + stage + '.name')).join(' → '))),
        list(copy('roles'), [copy('roleOwner'), copy('roleReview')]),
        list(copy('unresolved'), c.unresolved.map(item => {
          const question = data.questions.find(question => question.key === item.key);
          const label = item.key === 'workflow_composition' ? copy('workflowReview')
            : item.key === 'business_activities' && item.state === 'needs_review' ? copy('activityReview')
              : question ? qText(question) : item.label;
          return label + ' · ' + copy(item.state);
        })),
        list(copy('integrations'), c.integrations.map(item => copy(item.provider === 'website' ? 'websiteCapture' : 'emailSms') + ' · ' + copy(item.support) + ' · ' + copy('requires_verification'))),
        make('p', { text: copy('restricted') }),
        approved_navigation.length ? make('div', {}, make('h4', { text: copy('shortcuts') }),
          make('ul', {}, approved_navigation.map(item => make('li', {}, make('a', { href: '#' + item.route, text: moduleLabel(item) }))))) : document.createDocumentFragment(),
        make('div', { class: 'ob-actions' }, ai, make('label', { class: 'ob-check' }, consent, copy('consent')), approve,
          trigger(copy('reload'), () => loadAdaptive(host))), history);
      if (current.configuration.activities.length) {
        host.append(operatingContextPanel(current, trigger, status, () => loadAdaptive(host)));
      }
      if (current.revision) {
        const live = make('div');
        const panel = make('details', { class: 'ob-template' }, make('summary', { text: copy('activation') }), live);
        panel.addEventListener('toggle', () => {
          if (panel.open && !live.hasChildNodes()) loadActivation(live, current, moduleLabel);
        });
        host.append(panel);
      }
      await loadHistory();
    } catch (error) { status.textContent = adaptiveError(error); }
  }

  function operatingContextPanel(current, trigger, status, refresh) {
    const labels = (key, control) => make('label', { class: 'ob-context-field' }, copy(key), control);
    const select = (choices, value, label = key => key) => {
      const input = make('select', {}, choices.map(key => make('option', { value: key, text: copy(label(key)) })));
      input.value = value;
      return input;
    };
    const payerLabel = key => key === 'mixed' ? 'mixedPayers' : key;
    const body = [];
    const expect = { expected_revision: current.revision, expected_context: current.context };
    const confirmed = make('input', { type: 'checkbox' });
    const review = make('div', { role: 'status', 'aria-live': 'polite' });
    const records = make('div');
    let preview;
    const invalidate = () => {
      preview = null;
      confirmed.checked = false;
      apply.disabled = true;
      review.replaceChildren();
    };
    records.addEventListener('input', invalidate);
    for (const activity of current.configuration.activities) {
      const saved = activity.operating_context?.declaration;
      const fields = {
        role: select(['unknown', 'primary', 'secondary'], saved?.role || 'unknown'),
        model: select(['unknown', 'conflicting', 'services', 'products', 'hybrid'], saved?.model || 'unknown'),
        payer: select(['unknown', 'conflicting', 'customer', 'insurer', 'public_funding', 'mixed'], saved?.payer || 'unknown', payerLabel),
        scope: select(['research', 'ordinary', 'evidence', 'regulated', 'provider', 'unsupported'], saved?.scope || 'research'),
      };
      const locations = make('div');
      const locationRows = new Map();
      const addLocation = (site = {}) => {
        const fields = {
          code: make('input', { type: 'text', maxlength: 48, value: site.code || '', dir: 'auto' }),
          mode: select(['unknown', 'premises', 'mobile', 'online'], site.mode || 'unknown'),
          state: select(['unknown', 'conflicting', 'reported'], site.state || 'unknown'),
          country: make('input', { type: 'text', maxlength: 2, dir: 'ltr', value: site.country || '' }),
          region: make('input', { type: 'text', maxlength: 8, dir: 'ltr', value: site.region || '' }),
        };
        const row = make('div', { class: 'ob-template' }, ...Object.entries(fields).map(([key, field]) => labels('site_' + key, field)));
        const update = () => { fields.country.disabled = fields.region.disabled = fields.state.value !== 'reported'; };
        fields.state.addEventListener('change', update);
        update();
        row.append(trigger(copy('removeSite'), () => {
          locationRows.delete(row);
          row.remove();
          add.disabled = false;
          invalidate();
        }));
        locationRows.set(row, fields);
        locations.append(row);
        if (locationRows.size >= 8) add.disabled = true;
      };
      const add = trigger(copy('addSite'), () => { if (locationRows.size < 8) addLocation(); invalidate(); },
        () => locationRows.size >= 8);
      (saved?.locations || []).forEach(addLocation);
      const name = make('legend', { dir: 'auto', text: activity.label });
      records.append(make('fieldset', { class: 'ob-template' }, name,
        make('p', {}, copy('activityIdentifier'), ' ', make('code', { dir: 'ltr', text: activity.key })),
        ...Object.entries(fields).map(([key, field]) => labels('context_' + key, field)), locations, add));
      body.push(() => {
        const read = controls => Object.fromEntries(Object.entries(controls).map(([key, field]) => [key, field.value]));
        const sites = [...locationRows.values()].map(controls => ({
          ...read(controls), country: controls.country.disabled ? null : controls.country.value.trim() || null,
          region: controls.region.disabled ? null : controls.region.value.trim() || null,
        }));
        const declaration = { ...read(fields), locations: sites };
        return saved || declaration.role !== 'unknown' || declaration.model !== 'unknown' || declaration.payer !== 'unknown' ||
          declaration.scope !== 'research' || sites.length ? { key: activity.key, declaration } : null;
      });
    }
    const registered = current.metadata.jurisdiction;
    const previewButton = trigger(copy('previewContext'), async () => {
      invalidate();
      const activities = body.map(read => read()).filter(Boolean);
      if (!activities.length) { status.textContent = copy('invalid'); return; }
      const snapshot = JSON.stringify(activities);
      const result = await api(configPath + '/operating-context/preview', {
        method: 'POST', body: JSON.stringify({ ...expect, activities }),
      });
      if (snapshot !== JSON.stringify(body.map(read => read()).filter(Boolean))) return;
      preview = { activities, operating_token: result.operating_token };
      review.replaceChildren(make('h4', { text: copy('previewContext') }), make('ul', {}, result.configuration.activities.map(item => {
        const context = item.operating_context;
        if (!context) return make('li', {}, item.label + ' · ' + copy('unknown'));
        const { declaration: d } = context;
        return make('li', { dir: 'auto' }, [item.label, copy(d.role), copy(d.model), copy(payerLabel(d.payer)), copy(d.scope),
          copy('descriptiveReadiness'), copy(context.readiness), copy(context.review === 'owner_reviewed' ? 'ownerReviewOnApproval' : context.review),
          copy('verifiedAuthorisation'), copy('authorisationUnverified')].join(' · '),
        make('ul', {}, d.locations.map(site => make('li', { dir: 'auto' },
          [site.code, copy(site.mode), copy(site.state), [site.country, site.region].filter(Boolean).join('-')].filter(Boolean).join(' · ')))));
      })));
      apply.disabled = false;
    });
    const apply = trigger(copy('approveContext'), async () => {
      if (!preview || !confirmed.checked) { status.textContent = copy('confirm'); return; }
      await api(configPath + '/operating-context/approve', {
        method: 'POST', body: JSON.stringify({ ...expect, ...preview, consent: true }),
      });
      await refresh();
    });
    apply.disabled = true;
    return make('details', { class: 'ob-template ob-body ob-operating-context' }, make('summary', { text: copy('operatingContext') }),
      make('p', { text: copy('operatingContextHelp') }), make('p', {}, copy('registeredLocation'), ' ',
        [registered.country, registered.region].filter(Boolean).join('-') || copy('unknown')),
      records, previewButton, review,
      make('label', { class: 'ob-check' }, confirmed, copy('contextConsent')), apply);
  }

  async function loadActivation(host, approved, moduleLabel) {
    const path = '/api/saas/workspace-activation';
    const status = make('p', { role: 'status', 'aria-live': 'polite', text: copy('loading') });
    host.replaceChildren(status);
    const showError = error => {
      const key = {
        manual_changes: 'manual_changes', activation_failed: 'activationFailed',
        plan_changed: 'activationPlanChanged', activation_changed: 'activationRevisionChanged',
        rollback_target_changed: 'activationRollbackChanged', workflow_changed: 'activationWorkflowChanged',
        activation_blocked: 'activationBlocked', preview_changed: 'activationPreviewChanged',
      }[error.data?.code];
      const notices = error.data?.issues ?? [];
      status.textContent = [key ? copy(key) : adaptiveError(error), ...notices.map(code => copy(code))].join(' ');
    };
    const button = (key, run) => make('button', { type: 'button', class: 'secondary-button', text: copy(key), onclick: async event => {
      const control = event.currentTarget;
      control.disabled = true;
      try { await run(); } catch (error) { showError(error); }
      finally { control.disabled = false; }
    } });
    const textList = (key, values) => make('p', {}, make('strong', { text: copy(key) + ' · ' }), values.join(', ') || copy('none'));
    const modules = keys => keys.map(key => moduleLabel({ key, label: key }));
    const capabilityLabel = key => {
      const view = key === 'media' ? 'video' : key === 'settings' ? 'onboarding' : key;
      const label = t('nav.page.' + view);
      return label === 'nav.page.' + view ? moduleLabel({ key, label: key }) : label;
    };
    const stages = keys => keys.map(key => t('wg.s.' + key + '.name'));
    const settings = (title, snapshot) => make('div', { class: 'ob-template' },
      make('h4', { text: copy(title) }),
      textList('moduleMode', [copy(snapshot.module_mode)]),
      textList('activeModules', modules(snapshot.enabled)),
      textList('pipelineMode', [copy(snapshot.pipeline_custom ? 'custom' : 'all'), ...stages(snapshot.pipeline)]));
    try {
      const state = await api(path);
      status.textContent = '';
      const history = make('div', { class: 'ob-template' }, make('h4', { text: copy('activationHistory') }));
      const workflow = make('select', { 'aria-label': copy('chooseWorkflow') },
        make('option', { value: '', text: copy('defaultWorkflow') }),
        (approved.metadata.composition?.workflows || []).map(item => make('option', { value: item.model, text: copy(item.model) })));
      const output = make('div');
      const broader = make('input', { type: 'checkbox' });
      workflow.onchange = broader.onchange = () => output.replaceChildren();
      async function preview(rollback_revision = null) {
        const request = { plan_revision: state.plan_revision, expected_revision: state.expected_revision,
          workflow: rollback_revision ? null : workflow.value || null, rollback_revision,
          ...(!rollback_revision && broader.checked ? { broader: true } : {}) };
        const answer = await api(path + '/preview', { method: 'POST', body: JSON.stringify(request) });
        const result = answer.result;
        const confirm = make('input', { type: 'checkbox' });
        output.replaceChildren(
          settings('proposedConfiguration', result.after),
          textList('enable', modules(result.enable)), textList('disable', modules(result.disable)),
          textList('retain', modules(result.retain)), textList('stagesAdded', stages(result.stages_added)),
          textList('currentNavigation', result.navigation_before.map(capabilityLabel)),
          textList('navigationChange', result.navigation.map(capabilityLabel)),
          textList('chooseWorkflow', result.workflow ? [copy(result.workflow)] : []),
          textList('workflows', result.workflows.map(item => [copy(item.model), ...stages(item.stages)].join(' · '))),
          textList('separateAction', [...modules(result.separate_modules), ...result.restrictions.map(key => copy(key))]),
          make('ul', {}, result.issues.map(key => make('li', { text: copy(key) }))));
        if (result.capabilities?.length) output.append(
          textList('approvedCapabilities', result.capabilities.map(item => capabilityLabel(item.id) + ' · ' +
            copy('cap_' + item.state) + (item.reason ? ' · ' + copy(item.reason) : ''))));
        if (result.prerequisites?.length) output.append(make('ul', {}, result.prerequisites.map(item =>
          make('li', {}, make('a', { href: '#' + item.path, text: capabilityLabel(item.id) }), ' · ' + copy(item.reason)))));
        if (answer.state !== 'preview') {
          output.append(make('p', { role: 'status', text: copy('activationBlocked') }));
          return;
        }
        output.append(make('div', { class: 'ob-actions' },
          make('label', { class: 'ob-check' }, confirm, copy('confirmActivation')),
          button('applyActivation', async () => {
            if (!confirm.checked) { status.textContent = copy('activationConsent'); return; }
            const applied = await api(path + '/approve', { method: 'POST', body: JSON.stringify({ ...request, token: answer.token, consent: true }) });
            await loadActivation(host, approved, moduleLabel);
            host.querySelector('[role="status"]').textContent = copy(applied.state === 'superseded' ? 'activationSuperseded' : 'activationApplied') + ' · ' + copy('revision', { n: applied.activation.revision });
          })));
      }
      function showHistory(page) {
        for (const item of page.history) {
          const line = make('p', { text: [
            copy('revision', { n: item.revision }), copy(item.state === 'applied' ? 'activationApplied' : 'activationSuperseded'),
            new Date(item.applied_at).toLocaleString(locale()),
            item.rollback_of ? copy('restored', { n: item.rollback_of }) : null,
          ].filter(Boolean).join(' · ') });
          const details = make('details', {}, make('summary', { text: copy('view', { n: item.revision }) }),
            settings('activeConfiguration', item.result.after), textList('enable', modules(item.result.enable)),
            textList('disable', modules(item.result.disable)), textList('stagesAdded', stages(item.result.stages_added)));
          history.append(line, details);
          if (item.state === 'applied' && !item.rollback_of) history.append(button('previewRollback', () => preview(item.revision)));
        }
        if (page.next_before) {
          const more = button('older', async () => {
            showHistory(await api(path + '?before=' + encodeURIComponent(page.next_before)));
            more.remove();
          });
          history.append(more);
        }
      }
      showHistory(state);
      if (!state.history.length) history.append(make('p', { text: copy('emptyHistory') }));
      host.replaceChildren(status, make('p', { class: 'muted', text: copy('activationIntro') }),
        settings('activeConfiguration', state.current),
        make('div', { class: 'ob-actions' },
          make('label', { class: 'ob-check' }, copy('chooseWorkflow'), workflow),
          make('label', { class: 'ob-check' }, broader, copy('broaderActivation')),
          button('previewActivation', () => preview())),
        output, history);
    } catch (error) { showError(error); }
  }

  function summary() {
    const list = make('ol', { class: 'ob-summary' });
    data.questions.forEach((q, i) => {
      const a = data.session.answers[q.key];
      list.append(make('li', { class: i === step ? 'is-current' : '' },
        make('div', {}, make('b', { text: qText(q) }), make('p', { class: a?.value ? '' : 'muted', text: a?.value ? (a.value.length > 160 ? a.value.slice(0, 160) + '…' : a.value) : a?.state ? copy(a.state) : t('ob.notAnswered') })),
        make('button', { type: 'button', class: 'secondary-button', text: t('ob.edit'), 'aria-label': `${t('ob.edit')}: ${qText(q)}`, onclick: () => go(i) })));
    });
    return make('details', { class: 'ob-answers', open: data.session.answered > 0 }, make('summary', { text: `${t('ob.yourAnswers')} (${data.session.answered})` }), list);
  }

  // Moving between questions is saved too, so the next visit opens where the owner was.
  async function go(i) {
    step = Math.max(0, Math.min(i, data.questions.length));
    render($('#ob-interview'));
    $('#ob-interview textarea')?.focus();
    const target = step;
    navigationSave = navigationSave.then(async () => {
      try {
        const d = await api('/api/saas/onboarding/interview/step', { method: 'PUT', body: JSON.stringify({ step: target, revision: data.session.revision }) });
        accept(d);
      } catch (error) {
        if (error.data?.session) data.session = error.data.session;
      }
    });
    await navigationSave;
  }

  let interviewContext = 0;
  let interviewLoad = 0, interviewRetired = false;
  const clearInterview = () => {
    interviewContext += 1;
    data = null;
    const host = $('#ob-interview');
    if (host) {
      delete host.dataset.loaded;
      host.replaceChildren();
    }
  };
  window.addEventListener('superpro:context-invalidated', () => { interviewRetired = true; clearInterview(); });
  window.addEventListener('superpro:access-changed', clearInterview);
  window.addEventListener('pagehide', () => { interviewRetired = true; clearInterview(); });

  async function show(force = false) {
    const view = $('#onboarding-view'); if (interviewRetired || !view || view.hidden) return;
    let host = $('#ob-interview');
    if (!host) { host = make('article', { class: 'panel ob-interview', id: 'ob-interview', 'aria-labelledby': 'ob-title' }); const heading = view.querySelector('.page-heading'); if (heading) heading.after(host); else view.prepend(host); }
    if (host.dataset.loaded && !force) return; host.dataset.loaded = '1';
    const context = interviewContext, request = ++interviewLoad;
    const current = () => context === interviewContext && request === interviewLoad;
    try {
      const result = await api('/api/saas/onboarding/interview');
      if (!current()) return;
      data = result;
      step = data.session.status === 'answered' ? data.questions.length : data.session.step;
      render(host);
    } catch (error) {
      if (!current()) return;
      host.replaceChildren(make('p', { class: 'muted', role: 'status', text: error.message }));
      delete host.dataset.loaded;
    }
  }
  window.addEventListener('gds:viewchange', () => setTimeout(show, 0));
  window.addEventListener('hashchange', () => setTimeout(show, 50));
  window.addEventListener('oprun:locale-changed', () => { if (data) render($('#ob-interview')); });
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', () => setTimeout(show, 300)) : setTimeout(show, 300);
  window.OprunInterview = { reload: () => show(true) };
})();

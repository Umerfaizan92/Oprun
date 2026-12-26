const section = document.querySelector('.workforce-review');
const roster = section?.querySelector('[data-workforce-roster]');
const profiles = section?.querySelector('[data-workforce-profiles]');
const walkthrough = section?.querySelector('[data-workforce-walkthrough]');
const videoHost = walkthrough?.querySelector('[data-workforce-video]');
const form = document.querySelector('#assistant-form');

if (form && !form.elements.namedItem('agent_id')) {
  const field = document.createElement('input');
  field.type = 'hidden';
  field.name = 'agent_id';

  const selection = document.createElement('div');
  selection.className = 'workforce-selection';
  selection.hidden = true;

  const label = document.createElement('span');
  label.setAttribute('role', 'status');

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'secondary-button';
  clear.textContent = 'Use general AI Assistant';

  function resetAgent() {
    field.value = '';
    label.textContent = '';
    selection.hidden = true;
  }

  clear.addEventListener('click', resetAgent);
  form.addEventListener('reset', resetAgent);
  window.addEventListener('superpro:context-invalidated', resetAgent);
  window.addEventListener('superpro:access-changed', resetAgent);
  window.addEventListener('pagehide', resetAgent);

  selection.append(label, clear);
  form.prepend(field, selection);

  form.addEventListener('oprun:select-workforce-agent', event => {
    field.value = event.detail.id;
    label.textContent = 'Selected draft specialist: ' + event.detail.name;
    selection.hidden = false;
  });

  document.addEventListener('click', event => {
    if (event.target.closest('[data-prompt]')) resetAgent();
  });
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function addProfile(agent) {
  const card = element('details', '');
  card.className = 'workforce-profile';
  card.dataset.agentId = agent.id;
  const summary = element('summary', '');
  const portrait = document.createElement('img');
  portrait.className = 'workforce-portrait';
  portrait.alt = '';
  portrait.width = 56;
  portrait.height = 56;
  portrait.loading = 'lazy';
  portrait.decoding = 'async';
  portrait.src = '/api/saas/ai/threads?view=workforce-portrait&agent=' + encodeURIComponent(agent.id);
  portrait.addEventListener('error', () => portrait.remove());
  const identity = element('span', '');
  identity.className = 'workforce-identity';
  identity.append(
    element('strong', agent.name),
    element('small', agent.role),
    element('small', agent.department)
  );
  summary.append(portrait, identity);
  const type = element('span', 'Proposed AI character');
  type.className = 'status-pill';
  summary.append(type);
  const draft = element('button', 'Prepare workspace draft');
  draft.type = 'button';
  draft.className = 'secondary-button';
  draft.addEventListener('click', () => {
    if (!form || section.closest('[hidden]')) return;
    const { title, message } = form.elements;
    if (title.value || message.value) {
      card.querySelector('[role=status]').textContent = 'An instruction is already in the composer. Clear or save it before preparing another.';
      return;
    }
    form.dispatchEvent(new CustomEvent(
      'oprun:select-workforce-agent',
      {detail:{id:agent.id,name:agent.name}}
    ));
    title.value = agent.role + ' review';
    message.value = agent.draft;
    message.dispatchEvent(new Event('input', { bubbles:true }));
    status.textContent = 'Draft ready in Saved operational tasks. Review it before saving.';
    form.dispatchEvent(new CustomEvent(
      'superpro:reveal-section', {bubbles:true}
    ));
    title.focus({preventScroll:true});
    form.scrollIntoView({block:'start',behavior:'auto'});
  });
  const status = element('p', '');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  const facts = element('dl', '');
  facts.className = 'workforce-profile-facts';
  for (const [label, value] of [
    ['Department', agent.department],
    ['Specialty', agent.specialty],
    ['Supported draft tasks', agent.tasks],
    ['Escalation and approval', agent.escalation],
    ['Available workflow', agent.workflow],
  ]) {
    facts.append(element('dt', label), element('dd', value));
  }
  const introduction = element('details', '');
  introduction.className = 'workforce-introduction';
  introduction.append(element('summary', 'Watch introduction'));
  const playerHost = element('div', '');
  introduction.append(playerHost);
  introduction.addEventListener('toggle', () => {
    if (!introduction.open || !card.open || !roster.open) {
      playerHost.querySelector('video')?.pause();
      return;
    }
    if (playerHost.childElementCount) return;
    const id = encodeURIComponent(agent.id);
    const player = createVideo(agent.name + ' · AI character introduction',
      '/api/saas/ai/threads?view=workforce-intro&agent=' + id,
      '/api/saas/ai/threads?view=workforce-intro-captions&agent=' + id);
    player.addEventListener('error', () => playerHost.replaceChildren(element('p', 'Video unavailable. Read the profile above.')));
    playerHost.append(player);
  });
  card.addEventListener('toggle', () => {
    if (!card.open) playerHost.querySelector('video')?.pause();
  });
  card.append(summary, element('p', agent.introduction), facts,
    element('p', agent.availability),
    element('p', 'Instructions can be attributed to this specialist and saved in workspace task history. Responses require human review. Independent execution is not enabled.'),
    introduction, draft, status);
  profiles.append(card);
}

for (const entry of document.querySelectorAll('[data-open-workforce]')) {
  entry.addEventListener('click', () => requestAnimationFrame(() => {
    if (!roster || section.closest('[hidden]')) return;
    roster.open = true;
    roster.querySelector('summary').focus();
  }));
}

if (section) {
  fetch('/api/public/preview-status', {cache:'no-store'}).then(response => response.json()).then(status => {
    if (!status.isolated_preview) return;
    const link = element('a', 'Preview the public workforce design');
    link.href = '/api/saas/ai/threads?view=workforce-public-preview';
    fetch(link.href, {method:'HEAD', cache:'no-store'}).then(response => {
      if (response.ok) section.querySelector('.workforce-review-hero div').append(link);
    }).catch(() => {});
  }).catch(() => {});
}

let revision = 0;
let pending = false;
roster?.addEventListener('toggle', async () => {
  if (!roster.open) {
    profiles.querySelectorAll('video').forEach(video => video.pause());
    return;
  }
  if (pending || profiles.querySelector('.workforce-profile')) return;
  const current = revision;
  pending = true;
  profiles.replaceChildren(element('p', 'Loading proposed profiles…'));
  try {
    const response = await fetch('/api/saas/ai/threads?view=workforce-candidates', {cache:'no-store'});
    if (!response.ok) throw new Error('Roster unavailable');
    const data = await response.json();
    if (current !== revision) return;
    profiles.replaceChildren();
    data.candidates.forEach(addProfile);
  } catch {
    if (current === revision) profiles.replaceChildren(element('p', 'Proposed profiles are unavailable for this workspace.'));
  } finally {
    if (current === revision) pending = false;
  }
});
window.addEventListener('superpro:context-invalidated', () => {
  revision++;
  pending = false;
  if (roster) roster.open = false;
  profiles?.replaceChildren();
});

function createVideo(label, source, captionsSource, poster) {
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'none';
  if (poster) video.poster = poster;
  video.setAttribute('aria-label', label);
  for (const [url, type] of [[source, 'video/webm'], [source + '&format=mp4', 'video/mp4']]) {
    const candidate = document.createElement('source');
    candidate.src = url;
    candidate.type = type;
    video.append(candidate);
  }
  const lastSource = video.lastElementChild;
  lastSource.addEventListener('error', () => video.dispatchEvent(new Event('error')));
  const captions = document.createElement('track');
  captions.kind = 'captions';
  captions.srclang = 'en';
  captions.label = 'English';
  captions.default = true;
  captions.src = captionsSource;
  video.append(captions);
  return video;
}

const onboardingGuide = document.querySelector('#workspace-onboarding-guide');
onboardingGuide?.addEventListener('toggle', () => {
  const host = onboardingGuide.querySelector('[data-workspace-guide]');
  if (!onboardingGuide.open) {
    host.querySelector('video')?.pause();
    return;
  }
  if (host.childElementCount) return;
  const video = createVideo('Synthetic workspace setup guide',
    '/api/saas/ai/threads?view=workspace-onboarding-video',
    '/api/saas/ai/threads?view=workspace-onboarding-captions');
  video.addEventListener('error', () => host.replaceChildren(element('p', 'The setup guide is currently unavailable.')));
  host.append(video);
});

walkthrough?.addEventListener('toggle', () => {
  if (!walkthrough.open) {
    videoHost.querySelector('video')?.pause();
    return;
  }
  if (videoHost.childElementCount) return;
  const video = createVideo('Synthetic workforce draft walkthrough',
    '/api/saas/ai/threads?view=workforce-video', '/api/saas/ai/threads?view=workforce-captions');
  video.addEventListener('error',() => {
    videoHost.replaceChildren(element('p','Video unavailable. Read the transcript below.'));
  });
  videoHost.append(video);
});
window.addEventListener('superpro:context-invalidated', () => {
  if (walkthrough) walkthrough.open = false;
  videoHost?.replaceChildren();
});


const moduleGuides = document.getElementById('manual-module-guides');
const moduleGuideList = moduleGuides?.querySelector('[data-module-guide-list]');
function updateModuleGuides() {
  if (!moduleGuides) return;
  const allowed = window.GDS_SESSION?.demo_module_guides === true;
  moduleGuides.hidden = !allowed;
  if (!allowed || moduleGuideList.childElementCount) return;
  for (const [key, title] of [
    ['customers', 'Customers'], ['jobs', 'Jobs'], ['inbox', 'Inbox'],
    ['assistant', 'AI Assistant'], ['approvals', 'Approvals'], ['growth', 'Growth'],
  ]) {
    const disclosure = element('details');
    disclosure.className = 'workforce-roster';
    disclosure.append(element('summary', title));
    disclosure.addEventListener('toggle', () => {
      const active = disclosure.querySelector('video');
      if (!disclosure.open) return active?.pause();
      if (active) return;
      const source = '/api/saas/demo-module-guide?module=' + key;
      const player = createVideo(title + ' walkthrough', source, source + '&format=vtt', source + '&format=webp');
      player.addEventListener('error', () => {
        player.replaceWith(element('p', 'This walkthrough is currently unavailable.'));
      }, { once: true });
      disclosure.append(player);
    });
    moduleGuideList.append(disclosure);
  }
}
window.addEventListener('superpro:workspace-ready', updateModuleGuides);
window.addEventListener('superpro:context-invalidated', () => {
  if (!moduleGuideList) return;
  moduleGuideList.replaceChildren();
  moduleGuides.hidden = true;
});
window.addEventListener('gds:viewchange', event => {
  if (event.detail.view === 'manual') updateModuleGuides();
  else if (moduleGuideList) {
    for (const disclosure of moduleGuideList.querySelectorAll('details[open]')) disclosure.open = false;
  }
});
updateModuleGuides();

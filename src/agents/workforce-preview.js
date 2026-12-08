import { workforceCandidates } from './workforce-candidates.js';

const entities = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
const esc = value => String(value).replace(/[&<>"']/g, character => entities[character]);
const thread = '/api/saas/ai/threads';
const media = (view,id) => thread + '?view=' + view + '&amp;agent=' + encodeURIComponent(id);

export function renderWorkforcePreview() {
  const profiles = workforceCandidates.map(agent => `
    <article class="wf-preview-profile" id="${esc(agent.id)}" aria-labelledby="${esc(agent.id)}-title">
      <img width="288" height="288" loading="lazy" decoding="async" src="${media('workforce-portrait',agent.id)}" alt="">
      <div>
        <p class="wf-preview-department">${esc(agent.department)}</p>
        <h2 id="${esc(agent.id)}-title">${esc(agent.name)}</h2>
        <p><strong>${esc(agent.role)}</strong> · Fictional AI character</p>
        <p>${esc(agent.introduction)}</p>
        <dl>
          <dt>Specialty</dt><dd>${esc(agent.specialty)}</dd>
          <dt>Supported draft tasks</dt><dd>${esc(agent.tasks)}</dd>
          <dt>Approval and escalation</dt><dd>${esc(agent.escalation)}</dd>
          <dt>Intended schedule</dt><dd>${esc(agent.intendedSchedule)}. ${esc(agent.availability)}</dd>
        </dl>
        <details><summary>Watch introduction</summary>
          <video controls playsinline preload="none" aria-label="${esc(agent.name)} introduction">
            <source src="${media('workforce-intro',agent.id)}" type="video/webm">
            <source src="${media('workforce-intro',agent.id)}&amp;format=mp4" type="video/mp4">
            <track kind="captions" src="${media('workforce-intro-captions',agent.id)}" srclang="en" label="English" default>
          </video>
        </details>
      </div>
    </article>`).join('');
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow,noarchive">
  <title>AI workforce · Oprun private review</title>
  <script src="/saas/ds/appearance.js?v=20261203.web04"></script>
  <link rel="icon" href="/saas/oprun-icon.svg">
  <link rel="stylesheet" href="/saas/ds/workforce-preview.css">
</head>
<body>
  <header class="wf-preview-nav"><a href="/">OPRUN</a><a href="/saas/workspace.html#assistant">Back to AI Assistant</a></header>
  <main>
    <section class="wf-preview-hero" aria-labelledby="wf-title">
      <div><p>Private design review</p><h1 id="wf-title">Meet your AI workforce.</h1>
      <p>Explore fictional character proposals for workspace drafting and human review. Each profile describes intended responsibilities and approval boundaries.</p></div>
    </section>
    <nav class="wf-preview-index" aria-label="AI character profiles">${workforceCandidates.map(agent=>`<a href="#${esc(agent.id)}">${esc(agent.name)}</a>`).join('')}</nav>
    <section class="wf-preview-grid" aria-label="Proposed profiles">${profiles}</section>
  </main>
</body></html>`;
}

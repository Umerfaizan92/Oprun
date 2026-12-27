import assert from 'node:assert/strict';
import test from 'node:test';
import { workforceCandidates } from '../src/agents/workforce-candidates.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('Historical media is withheld while public artwork and authenticated profiles remain available', {
  timeout: 120000
}, async t => {
  const server = await startServer({
    JOBS_DISABLED: '1',
    PLATFORM_RECEIPT_DISPATCH: '0'
  });

  t.after(() => server.stop());

  const owner = await seedOwner(server, {
    email: 'media-boundary@example.test'
  });

  const paths = [
    '/saas/oprun-reel.mp4',
    '/saas/media/brand/oprun-globe-master.mp4',
    '/saas/media/demos/feature-reel.vtt'
  ];

  for (const name of [
    'business-sign-in',
    'command-centre',
    'finance',
    'oprun-brand',
    'oprun-overview'
  ]) {
    for (const ext of ['mp4','webm','vtt']) {
      paths.push(`/saas/media/demos/${name}.${ext}`);
    }
  }

  assert.equal(paths.length,18);

  let refusals = 0;

  for (const pathname of paths) {
    for (const method of ['GET','HEAD']) {
      const response = await fetch(server.base + pathname, {
        method,
        redirect: 'manual'
      });

      assert.equal(response.status,404,
        `${method} ${pathname}`);

      assert.match(
        response.headers.get('cache-control') || '',
        /no-store/
      );

      await response.arrayBuffer();
      refusals++;
    }
  }

  for (const pathname of [
    '/saas/media/demos/oprun-brand%2Emp4',
    '/saas/media/%64emos/oprun-brand.mp4',
    '/saas/media/demos/oprun-brand.mp4?v=1',
    '/saas/media/demos//oprun-brand.mp4',
    '/saas/media/demos/oprun-brand.mp4/'
  ]) {
    const response = await fetch(server.base + pathname, {
      redirect: 'manual',
      headers: { Range: 'bytes=0-1023' }
    });

    assert.equal(response.status,404,pathname);
    await response.arrayBuffer();
    refusals++;
  }

  console.log('Public media refusals:',refusals);

  const views = [
    'workforce-intro',
    'workforce-intro-captions',
    'workspace-onboarding-video',
    'workspace-onboarding-captions',
    'workforce-video',
    'workforce-captions'
  ];

  const agent = workforceCandidates[0].id;

  for (const view of views) {
    const route = '/api/saas/ai/threads?view='
      + view + '&agent=' + encodeURIComponent(agent);

    assert.equal(
      (await server.call('GET',route)).status,
      401,view
    );

    assert.equal(
      (await server.call('GET',route,{
        cookie:owner.cookie
      })).status,
      404,view
    );
  }

  console.log('Authenticated and anonymous video refusals: 12');

  for (const pathname of [
    '/',
    '/saas/sign-in.html',
    '/saas/media/brand/oprun-globe-poster-960.webp'
  ]) {
    const response = await fetch(server.base + pathname);
    assert.equal(response.status,200,pathname);
    await response.arrayBuffer();
  }

  const roster = await server.call(
    'GET',
    '/api/saas/ai/threads?view=workforce-candidates',
    {cookie:owner.cookie}
  );

  assert.equal(roster.status,200);
  assert.equal(roster.json.candidates.length,13);

  for (const candidate of workforceCandidates) {
    const response = await fetch(
      server.base +
      '/api/saas/ai/threads?view=workforce-portrait&agent=' +
      encodeURIComponent(candidate.id),
      {headers:{Cookie:owner.cookie}}
    );

    assert.equal(response.status,200,candidate.id);
    assert.match(
      response.headers.get('content-type') || '',
      /image\/webp/
    );

    await response.arrayBuffer();
  }

  console.log('Public pages, brand artwork and all 13 agent portraits preserved.');
});

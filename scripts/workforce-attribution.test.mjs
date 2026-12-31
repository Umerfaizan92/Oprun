import assert from 'node:assert/strict';
import test from 'node:test';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('Workforce attribution preserves tenant isolation and general tasks',
  {timeout:120000}, async t => {

  const server = await startServer({
    JOBS_DISABLED:'1',
    PLATFORM_RECEIPT_DISPATCH:'0',
    FREE_AI_MODE:'0',
    OPENAI_API_KEY:'',
    GEMINI_API_KEY:'',
    ANTHROPIC_API_KEY:''
  });

  t.after(() => server.stop());

  const owner = await seedOwner(server,{
    email:'workforce-owner@example.test'
  });

  const other = await seedOwner(server,{
    email:'workforce-other@example.test'
  });

  const endpoint = '/api/saas/ai/threads';

  const payload = {
    title:'Synthetic Workforce qualification',
    message:'Prepare a fictional enquiry handover for human review.',
    agent_id:'mira-ellison'
  };

  const post = (cookie,body,headers={}) =>
    server.call('POST',endpoint,{cookie,body,headers});

  const history = cookie =>
    server.call('GET',endpoint,{cookie});

  await t.test('Unauthenticated creation refused', async () => {
    const result = await server.call('POST',endpoint,{body:payload});
    assert.equal(result.status,401);
  });

  await t.test('Unknown agent refused', async () => {
    const result = await post(owner.cookie,{
      ...payload,agent_id:'unknown-agent'
    });
    assert.equal(result.status,400);
    assert.equal(result.json.code,'INVALID_WORKFORCE_AGENT');
  });

  await t.test('Platform agent cannot be used as subscriber specialist', async () => {
    const result = await post(owner.cookie,{
      ...payload,agent_id:'security'
    });
    assert.equal(result.status,400);
    assert.equal(result.json.code,'INVALID_WORKFORCE_AGENT');
  });

  let threadId;

  await t.test('Recognised specialist attribution persists', async () => {
    const result = await post(owner.cookie,payload);

    assert.equal(result.status,201,JSON.stringify(result.json));
    assert.equal(result.json.agent_id,'mira-ellison');
    assert.equal(result.json.source,'local-operational-fallback');

    threadId = result.json.id;
    assert.ok(threadId);

    const saved = await history(owner.cookie);
    assert.equal(saved.status,200);

    const thread = saved.json.threads.find(x=>x.id===threadId);

    assert.ok(thread);
    assert.equal(thread.agent_id,'mira-ellison');
    assert.equal(thread.response_source,'local-operational-fallback');
    assert.ok(thread.last_ai_response);
  });

  await t.test('Other tenant cannot retrieve attributed task', async () => {
    assert.ok(threadId,'Attribution prerequisite failed');

    const result = await history(other.cookie);

    assert.equal(result.status,200);
    assert.equal(
      result.json.threads.some(x=>x.id===threadId),
      false
    );
  });

  await t.test('Foreign organisation header refused', async () => {
    const result = await post(owner.cookie,payload,{
      'X-Organisation-Id':'00000000-0000-4000-8000-000000000001'
    });

    assert.equal(result.status,403);
  });

  await t.test('General AI Assistant remains compatible', async () => {
    const result = await post(owner.cookie,{
      title:'General synthetic task',
      message:'Prepare a fictional workspace checklist.'
    });

    assert.equal(result.status,201,JSON.stringify(result.json));
    assert.equal(result.json.agent_id,null);

    const saved = await history(owner.cookie);
    const thread = saved.json.threads.find(x=>x.id===result.json.id);

    assert.ok(thread);
    assert.equal(thread.agent_id,null);
    assert.equal(thread.response_source,'local-operational-fallback');
  });

});

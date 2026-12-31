import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import {startServer} from './test-server.mjs';
import {seedOwner} from './visual/session.mjs';

async function member(s, owner, role) {
  const db = new Database(s.dbPath), now = new Date().toISOString(), uid = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,email_verified,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?)').run(uid, `${role}-${uid.slice(0, 6)}@example.test`, `Test ${role}`, 'x', 'x', now, now);
  db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(owner.org, uid, role, now);
  db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
  db.close();
  const cookie = 'fp_session=' + token;
  const legal = await s.call('GET', '/api/saas/legal', { cookie }); const version = legal.json?.version || legal.json?.data?.version;
  if (version) await s.call('POST', '/api/saas/legal/accept', { cookie, body: { version, agree: true } });
  return { uid, cookie };
}

test('Workforce custom staff authorization', {
  timeout:120000
}, async t => {
  const s = await startServer({
    JOBS_DISABLED:'1',
    PLATFORM_RECEIPT_DISPATCH:'0',
    FREE_AI_MODE:'0',
    OPENAI_API_KEY:'',
    GEMINI_API_KEY:'',
    ANTHROPIC_API_KEY:''
  });

  t.after(() => s.stop());

  const owner = await seedOwner(s);
  const manager = await member(s,owner,'manager');
  const worker = await member(s,owner,'worker');
  const contractor = await member(s,owner,'contractor');

  const endpoint = '/api/saas/ai/threads';

  const body = {
    title:'Synthetic workforce permission check',
    message:'Prepare a fictional operational checklist.',
    agent_id:'mira-ellison'
  };

  const call = (actor,method,url,data) =>
    s.call(method,url,{cookie:actor.cookie,body:data});

  const permission = actor =>
    `/api/saas/team-accounts/members/${actor.uid}/permissions`;

  async function grant(actor,grants,by=owner) {
    const current = await call(
      owner,'GET',permission(actor)
    );
    assert.equal(current.status,200,current.text);

    return call(by,'PUT',permission(actor),{
      mode:'custom',
      revision:current.json.policy.revision,
      grants
    });
  }

  async function submit(actor) {
    return call(actor,'POST',endpoint,body);
  }

  await t.test('Manager without AI grants is refused',async()=>{
    assert.equal((await grant(manager,[])).status,200);
    assert.equal((await submit(manager)).status,403);
    assert.equal(
      (await call(manager,'GET',endpoint)).status,403
    );
  });

  await t.test('Read-only access cannot create tasks',async()=>{
    assert.equal(
      (await grant(manager,['ai.read'])).status,200
    );
    assert.equal(
      (await call(manager,'GET',endpoint)).status,200
    );
    assert.equal((await submit(manager)).status,403);
  });

  await t.test('Create without read cannot be granted',async()=>{
    assert.equal(
      (await grant(manager,['ai.create'])).status,400
    );
  });

  await t.test('Manager cannot grant own permissions',async()=>{
    assert.equal(
      (await grant(
        manager,['ai.read','ai.create'],manager
      )).status,403
    );
  });

  await t.test('Authorized staff see only own task history',async()=>{
    const ownerTask = await submit(owner);
    assert.equal(ownerTask.status,201,ownerTask.text);

    const allowed = await grant(
      manager,['ai.read','ai.create']
    );
    assert.equal(allowed.status,200,allowed.text);

    const task = await submit(manager);
    assert.equal(task.status,201,task.text);
    assert.equal(task.json.agent_id,'mira-ellison');

    const history = await call(manager,'GET',endpoint);
    assert.equal(history.status,200,history.text);
    assert.ok(history.text.includes(task.json.id));
    assert.ok(!history.text.includes(ownerTask.json.id));
  });

  await t.test('Revoked permission refuses subsequent creation',async()=>{
    assert.equal((await grant(manager,[])).status,200);
    assert.equal((await submit(manager)).status,403);
    assert.equal(
      (await call(manager,'GET',endpoint)).status,403
    );
  });

  await t.test('Field role ceiling prevents AI grants',async()=>{
    for(const actor of [worker,contractor]){
      const denied = await grant(
        actor,['ai.read','ai.create']
      );
      assert.equal(denied.status,400,denied.text);
      assert.equal(denied.json.code,'ROLE_CEILING');
      assert.equal((await submit(actor)).status,403);
    }
  });
});

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/test-server.mjs';
import { ownerContext, seedOwner } from '../../scripts/visual/session.mjs';
import { installC03Schema, validateC03Startup } from '../../src/c03-schema.js';

const route='/api/saas/c03/evidence';
const blank={status:'not_supplied',method:'none'};
const declared={status:'declared',method:'owner_attestation',issuer:'Synthetic Board',maskedReference:'****A2',conditionCodes:['scope_limited']};

async function fixture(t, enabled=true){
  const server=await startServer({OPRUN_TEST_C03_REGISTER:enabled?'1':'0'});
  t.after(()=>server.stop());
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  const owner=await seedOwner(server);
  const other=await seedOwner(server,{email:'other@c104.example.test'});
  installC03Schema(db);
  const worker=(org,status)=> {
    const id=randomUUID(), now=new Date().toISOString();
    db.prepare("INSERT INTO workers (id,organisation_id,full_name,employment_type,status,created_at,updated_at) VALUES (?,?,'Synthetic Worker','contractor',?,?,?)").run(id,org,status,now,now);
    return id;
  };
  const local=worker(owner.org,'active'), inactive=worker(owner.org,'inactive'), foreign=worker(other.org,'active');
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES (?,1,1,?,?,'synthetic',?,?)`).run(owner.org,JSON.stringify({packs:[],activities:[]}),
      JSON.stringify({jurisdiction:{country:'AU',region:'WA'},packs:[]}),owner.uid,new Date().toISOString());
  const create={action:'create',subject:{kind:'organisation'},category:'licence',configRevision:1,metadata:blank};
  const request=async(url=route,{actor=owner,body,key=randomUUID(),method=body?'POST':'GET'}={})=>{
    const response=await fetch(server.base+url,{method,headers:{cookie:actor?.cookie||'','content-type':'application/json','idempotency-key':key},
      body:body?JSON.stringify(body):undefined});
    return {status:response.status,cache:response.headers.get('cache-control'),json:await response.json().catch(()=>null)};
  };
  return {server,db,owner,other,local,inactive,foreign,create,request};
}

test('CP104 authorised summary pagination, immutable revision and replay through application routes',async t=>{
  const {db,owner,other,local,inactive,foreign,create,request}=await fixture(t);
  assert.deepEqual((await request()).json.items,[]);
  for(const workerId of [inactive,foreign]){
    assert.equal((await request(route,{body:{...create,subject:{kind:'worker',workerId}}})).status,404);
  }
  const key=randomUUID();
  const first=await request(route,{body:create,key});
  assert.equal(first.status,201,JSON.stringify(first.json));
  const id=first.json.evidence_id;
  assert.equal((await request(route,{body:{...create,subject:{kind:'worker',workerId:local}}})).status,201);
  const revise={action:'revise',evidenceId:id,expectedRevision:1,metadata:declared};
  assert.equal((await request(route,{body:revise})).status,200);
  assert.equal((await request(route,{body:revise})).json.code,'C03_REVISION_CONFLICT');
  assert.deepEqual((await request(route,{body:create,key})).json,first.json);
  assert.equal((await request(route,{body:{...create,category:'insurance'},key})).json.code,'C03_COMMAND_CONFLICT');
  const history=await request(route+'/'+id+'?revision=1');
  assert.equal(history.cache,'no-store');
  assert.equal(history.json.status,'not_supplied');
  assert.equal((await request(route+'/'+id,{actor:other})).status,404);
  const page=await request(route+'?limit=1');
  assert.equal(page.status,200,JSON.stringify(page.json));
  assert.equal(page.cache,'no-store');
  assert.equal(page.json.items.length,1);
  assert.deepEqual(Object.keys(page.json.items[0]).sort(),['category','evidence_id','kind','revision','status']);
  assert.ok(!JSON.stringify(page).includes('Synthetic Board'));
  const cursor=encodeURIComponent(page.json.nextCursor);
  const second=await request(route+'?limit=1&cursor='+cursor);
  assert.equal(second.json.nextCursor,null);
  assert.equal(second.json.items.length,1);
  assert.ok(second.json.items[0].evidence_id>page.json.items[0].evidence_id);
  for(const query of ['limit=0','limit=51','limit=1&limit=2','limit[]=1','cursor=bad','subject=unknown']){
    assert.equal((await request(route+'?'+query)).json.code,'C03_INVALID_PAGE');
  }
  assert.equal((await request(route+'?cursor='+cursor,{actor:other})).json.code,'C03_INVALID_PAGE');
  for(const role of ['admin','manager','employee','contractor']){
    db.prepare('UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?').run(role,owner.org,owner.uid);
    assert.ok((await request()).status>=400,role);
  }
  db.prepare("UPDATE memberships SET role='owner',status='suspended' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.ok((await request()).status>=400);
  db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.ok((await request()).status>=400);
  db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  db.prepare("UPDATE organisation_subscriptions SET trial_ends_at='2000-01-01T00:00:00.000Z' WHERE organisation_id=?").run(owner.org);
  assert.ok((await request()).status>=400);
  db.prepare("UPDATE organisation_subscriptions SET trial_ends_at='2099-01-01T00:00:00.000Z' WHERE organisation_id=?").run(owner.org);
  db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=?").run(owner.uid);
  assert.ok((await request()).status>=400);
  assert.ok((await request(route,{actor:null})).status>=400);
  assert.throws(()=>validateC03Startup(db),/approved writer cutover/);
});

test('CP104 owner list cannot be used in the ordinary application harness',async t=>{
  const {request}=await fixture(t,false);
  assert.equal((await request()).status,404);
  assert.equal((await request('/api/saas/me')).json.c03_owner_register,undefined);
});

test('CP104 actual owner browser create, revise and read history in responsive localised contexts',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CP104_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:process.env.TMPDIR||'/dev/shm'}});
  t.after(()=>browser.close());
  const {server,owner}=await fixture(t);
  for(const [locale,width,title,dir] of [
    ['en',1440,'Evidence register','ltr'],['hi',820,'साक्ष्य रजिस्टर','ltr'],['ur',390,'شواہد کا رجسٹر','rtl'],
    ['ar',390,'سجل الأدلة','rtl'],['ja',1024,'Evidence register','ltr'],
  ]){
    const changed=await server.call('PUT','/api/saas/preferences/language',{cookie:owner.cookie,body:{locale}});
    assert.ok(changed.status<300,changed.text);
    const context=await ownerContext(browser,server,owner,{viewport:{width,height:900}});
    try {
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(server.base+'/saas/workspace.html#workforce');
      const register=page.locator('#owner-evidence-register');
      await register.getByRole('heading',{name:title,exact:true}).waitFor({timeout:15000});
      assert.equal(await register.getAttribute('dir'),dir);
      assert.ok(await register.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if(locale==='en'){
        await register.getByRole('button',{name:'Add evidence'}).click();
        await register.locator('[name=subject]').selectOption('worker');
        await register.locator('[name=worker]').selectOption({label:'Synthetic Worker'});
        await register.locator('[name=category]').selectOption('licence');
        const attempts=[];
        await page.route('**'+route,async intercepted=>{
          const request=intercepted.request();
          if(request.method()!=='POST')return intercepted.continue();
          attempts.push([request.headers()['idempotency-key'],request.postData()]);
          if(attempts.length!==1)return intercepted.continue();
          const committed=await intercepted.fetch();
          assert.equal(committed.status(),201);
          await intercepted.abort();
        });
        await register.getByRole('button',{name:'Save',exact:true}).click();
        await register.getByRole('button',{name:/try save again|retry/i}).click();
        await register.getByRole('button',{name:'Revise evidence'}).click();
        assert.deepEqual(attempts[0],attempts[1]);
        await register.locator('[name=issuer]').fill('Synthetic Board');
        await register.getByRole('button',{name:'Save',exact:true}).click();
        await register.getByText(/Current record.*Revision 2/i).waitFor();
        await register.getByRole('button',{name:/older/i}).click();
        await register.getByText(/Revision history.*Revision 1/i).waitFor();
      }
      if(process.env.CP104_SCREENSHOTS)await register.screenshot({path:process.env.CP104_SCREENSHOTS+'/'+locale+'.png'});
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
});

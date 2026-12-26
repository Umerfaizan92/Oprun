import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import Database from 'better-sqlite3';
import {createDb} from '../src/db.js';
import {createOAuthApps} from '../src/oauth-apps.js';
import {checkOauthRedirect,createIntegrationOAuthStore} from '../src/integration-security.js';
import {createTenantTransports} from '../src/integration-transports.js';
import {backupCredentials,applyBackupEnv} from '../src/backup-env.js';
import {storageConfig} from '../src/object-storage.js';
import {installPayments} from '../src/payments.js';
import {createPlatformPay} from '../src/platform-pay.js';
import {installTenantIntegrationWebhooks} from '../src/integration-webhooks.js';

const dbFor=t=>{const db=new Database(':memory:');t.after(()=>db.close());return db};
const identityRuntime={encryptBundle:x=>x,decryptBundle:x=>typeof x==='string'?JSON.parse(x):x};
const routes=()=>{
  const posts=new Map();
  const app={post:(path,...handlers)=>posts.set(path,handlers.at(-1)),get(){},put(){},patch(){},delete(){}};
  async function post(path,req) {
    const res={code:200,status(code){this.code=code;return this},json(value){this.body=value;return this}};
    await posts.get(path)({get:()=>undefined,...req},res);
    return res;
  }
  return {app,post};
};

test('F01 corrupt workspace OAuth material cannot select a platform or foreign credential',t=>{
  const db=dbFor(t);
  db.exec("CREATE TABLE organisations(id TEXT PRIMARY KEY); INSERT INTO organisations VALUES ('tenant-a'),('tenant-b')");
  const apps=createOAuthApps({db,env:{GOOGLE_CLIENT_ID:'platform.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'platform-fixture'},encrypt:JSON.stringify,decrypt:JSON.parse});
  apps.save('tenant-a','youtube',{client_id:'workspace.apps.googleusercontent.com',client_secret:'workspace-fixture-secret'},'owner');
  assert.equal(apps.resolve('tenant-a','gmail').source,'workspace');
  db.prepare("UPDATE organisation_oauth_apps SET secret_enc='corrupt' WHERE organisation_id='tenant-a'").run();
  assert.equal(apps.resolve('tenant-a','gmail'),null);
  assert.equal(apps.resolve('tenant-b','gmail').source,'platform');
  assert.equal(apps.describe('tenant-a','gmail').own_app_unavailable,true);
  assert.equal(apps.describe('tenant-a','gmail').in_use,'none');
  assert.doesNotMatch(JSON.stringify(apps.describe('tenant-a','gmail')),/fixture-secret|platform-fixture/);
});

test('F01/F08 production callback requires trusted host and authority, even across an already-consumed flow',t=>{
  const uri='https://app.example/api/saas/integrations/oauth/tiktok/callback';
  assert.equal(checkOauthRedirect({production:true,provider:'tiktok',uri}).ok,false);
  assert.equal(checkOauthRedirect({production:true,provider:'tiktok',uri,allowedHosts:['other.example']}).ok,false);
  assert.equal(checkOauthRedirect({production:true,provider:'tiktok',uri,allowedHosts:['app.example']}).ok,true);
  assert.equal(checkOauthRedirect({production:true,provider:'tiktok',uri:'https://app.example/api/tiktok/callback',allowedHosts:['app.example']}).ok,true);
  const db=dbFor(t);
  db.exec("CREATE TABLE users(id,status); CREATE TABLE memberships(organisation_id,user_id,role,status); CREATE TABLE user_sessions(id,user_id,expires_at); INSERT INTO users VALUES ('u','active'); INSERT INTO memberships VALUES ('org','u','owner','active'); INSERT INTO user_sessions VALUES ('s','u','2099-01-01')");
  const options={db,secret:()=> 'synthetic',production:true};
  const payload={organisation_id:'org',user_id:'u',session_id:'s',provider:'tiktok',redirect_uri:uri,app_binding:'app-version-a'};
  const defaultDeny=createIntegrationOAuthStore(options);
  const first=defaultDeny.begin(payload);
  assert.equal(defaultDeny.consume(first.state,'tiktok',first.cookie.split(';')[0]),null);
  const allowed=createIntegrationOAuthStore({...options,authorised:()=>true});
  const flow=allowed.begin(payload);
  assert.equal(allowed.consume(flow.state,'tiktok',flow.cookie.split(';')[0]).app_binding,'app-version-a');
  assert.ok(allowed.stillAuthorised(flow.state));
  allowed.begin(payload);
  assert.equal(allowed.stillAuthorised(flow.state),false,'a newer attempt supersedes an in-flight exchange');
  db.exec('DELETE FROM user_sessions');
  assert.equal(allowed.stillAuthorised(flow.state),false);
});

test('F02 owned transport cannot silently reuse platform SMTP or decrypt a corrupt bundle',t=>{
  const db=dbFor(t);
  db.exec("CREATE TABLE organisation_integrations(organisation_id,provider,status,settings_json)");
  const add=db.prepare("INSERT INTO organisation_integrations VALUES (?,'email_sms','connected',?)");
  add.run('tenant-a',JSON.stringify({tenant_transport:true,token_bundle:JSON.stringify({sms:{api_key:'synthetic-sms'}})}));
  add.run('tenant-b',JSON.stringify({tenant_transport:true,token_bundle:'broken'}));
  const svc=createTenantTransports({db,runtime:identityRuntime});
  const platform={SMTP_HOST:'platform.example',SMTP_USER:'user',SMTP_PASS:'test-value',RESEND_API_KEY:'synthetic-resend'};
  const own=svc.environment('tenant-a',platform);
  assert.equal(own.SMTP_HOST,'');
  assert.equal(own.RESEND_API_KEY,'');
  assert.equal(own.TELNYX_API_KEY,'synthetic-sms');
  assert.throws(()=>svc.environment('tenant-b',platform),{status:409});
  assert.deepEqual(svc.environment('legacy-tenant',platform),{});
  assert.equal(svc.environment('platform',platform),platform);
});

test('F03 active backup configuration rejects cross-family and ambiguous credentials before normalizing',()=>{
  const mixed={BACKUP_S3_BUCKET:'backup',AWS_ACCESS_KEY_ID:'standard-id',BACKUP_S3_SECRET_ACCESS_KEY:'backup-secret'};
  assert.equal(applyBackupEnv(mixed).id,null);
  assert.equal(mixed.AWS_SECRET_ACCESS_KEY,undefined);
  const paired={BACKUP_S3_BUCKET:'backup',BACKUP_S3_ACCESS_KEY_ID:'backup-id',BACKUP_S3_SECRET_ACCESS_KEY:'backup-secret'};
  assert.equal(backupCredentials({...paired,AWS_ACCESS_KEY_ID:'other',AWS_SECRET_ACCESS_KEY:'other'}).id,null);
  assert.equal(backupCredentials({...paired,BACKUP_S3_SECRET_ACCESS_KEY:undefined}).secret,null);
  assert.equal(applyBackupEnv(paired).id.value,'backup-id');
  assert.equal(applyBackupEnv(paired).secret.value,'backup-secret');
  assert.equal(storageConfig({...paired,OBJECT_STORAGE_MODE:'s3',OBJECT_STORAGE_BUCKET:'primary',
    OBJECT_STORAGE_ACCESS_KEY_ID:'different-id',OBJECT_STORAGE_SECRET_ACCESS_KEY:'backup-secret'}).ready,false);
});

test('F04 verifies tenant, provider and exact PayPal order before declining a pending payment',async t=>{
  const db=createDb(':memory:');t.after(()=>db.close());
  const now=new Date().toISOString();
  for(const org of ['org-a','org-b']){
    db.prepare('INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(org,org,org,now,now);
    db.prepare('INSERT INTO payment_settings(organisation_id,paypal_client_id,paypal_secret_enc,paypal_webhook_id,updated_at) VALUES (?,?,?,?,?)')
      .run(org,'synthetic-client',JSON.stringify({v:'synthetic-secret'}),'synthetic-hook',now);
    db.prepare('INSERT INTO work_orders(id,organisation_id,title,start_at,created_at,updated_at) VALUES (?,?,?,?,?,?)')
      .run('job-'+org,org,'Synthetic work',now,now,now);
  }
  const add=db.prepare("INSERT INTO job_payments(id,organisation_id,work_order_id,provider,method,status,amount_cents,provider_ref,created_at,updated_at) VALUES (?,?,?,?,?,'pending',1000,?,?,?)");
  for(const [id,org,provider,ref] of [['p-a','org-a','paypal','order-a'],['p-b','org-b','paypal','order-b'],['p-stripe','org-a','stripe','session-x']]){
    add.run(id,org,'job-'+org,provider,'card',ref,now,now);
  }
  const {app,post}=routes();
  installPayments(app,{db,env:{},runtime:identityRuntime,requireSaasUser:()=>{},requireSaasRole:()=>()=>{},financeRoles:[],
    fetchImpl:async url=>Response.json(String(url).endsWith('/token')?{access_token:'synthetic'}:{verification_status:'SUCCESS'})});
  const decline=(event,id,order)=>post('/api/webhooks/payments/paypal/:orgId',{
    params:{orgId:'org-a'},body:{id:event,event_type:'PAYMENT.CAPTURE.DECLINED',
      resource:{custom_id:id,supplementary_data:{related_ids:{order_id:order}}}},
  });
  const read=id=>db.prepare('SELECT status FROM job_payments WHERE id=?').pluck().get(id);
  for(const [event,id,order] of [['e1','p-stripe','session-x'],['e2','p-b','order-b'],['e3','p-a','wrong-order'],['e4','p-a',undefined]]){
    assert.equal((await decline(event,id,order)).body.outcome,'unmatched');
    assert.equal(read(id),'pending');
  }
  db.exec("CREATE TRIGGER reject_decline BEFORE UPDATE OF outcome ON payment_events BEGIN SELECT RAISE(ABORT,'synthetic outcome fault'); END");
  assert.equal((await decline('ok','p-a','order-a')).code,503);
  assert.equal(read('p-a'),'pending');
  assert.equal(db.prepare("SELECT count(*) FROM payment_events WHERE event_id='ok'").pluck().get(),0);
  db.exec('DROP TRIGGER reject_decline');
  assert.equal((await decline('ok','p-a','order-a')).body.outcome,'failed');
  assert.equal(read('p-a'),'failed');
  assert.equal((await decline('ok','p-a','order-a')).body.duplicate,true);
  assert.equal(db.prepare("SELECT count(*) FROM payment_notices WHERE payment_id='p-a'").pluck().get(),1);
});

test('F05/F06 signed platform settlement needs the attempt, is retryable after an error and reconciles once',async t=>{
  const db=dbFor(t);
  db.exec("CREATE TABLE platform_invoices(id TEXT PRIMARY KEY,organisation_id TEXT,total_cents INTEGER,status TEXT,payment_ref TEXT); INSERT INTO platform_invoices VALUES ('invoice','tenant-a',1000,'sent',NULL); CREATE TABLE IF NOT EXISTS organisations(id TEXT PRIMARY KEY); INSERT OR IGNORE INTO organisations VALUES ('tenant-a')");
  let calls=0, fail=true;
  const pay=createPlatformPay({db,env:{PUBLIC_BASE_URL:'https://app.example'},runtime:identityRuntime,settle:async(id,{reference})=>{
    calls++;
    db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=?").run(reference,id);
    if(fail)throw new Error('Synthetic private details');
  }});
  const secret='synthetic-signing-key';
  const config=JSON.stringify({v:{secret_key:'sk_test_fixture',webhook_secret:secret}});
  db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES ('stripe',1,?,'now')")
    .run(config);
  const {app,post}=routes();
  pay.install(app,{requireAdmin:()=>{}});
  const hook=(livemode=false,account)=> {
    const body={livemode,account,type:'checkout.session.completed',data:{object:{id:'session',payment_status:'paid',currency:'aud',amount_total:1000,client_reference_id:'invoice',payment_intent:'intent'}}};
    const rawBody=Buffer.from(JSON.stringify(body));
    const now=Math.floor(Date.now()/1000);
    const signature=createHmac('sha256',secret).update(now+'.').update(rawBody).digest('hex');
    return post('/api/webhooks/payments/platform-stripe',{body,rawBody,get:()=>`t=${now},v1=${signature}`});
  };
  assert.equal((await hook()).code,200);
  assert.equal(calls,0);
  db.exec("INSERT INTO platform_pay_attempts VALUES ('attempt','invoice','stripe','session','created',NULL,'now')");
  db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)')
    .run('attempt','tenant-a',createHash('sha256').update(config).digest('hex'));
  await hook(true);
  await hook(false,'acct_other');
  assert.equal(calls,0);
  const result=await hook();
  assert.equal(result.code,503);
  assert.deepEqual(result.body,{ok:false});
  fail=false;
  assert.equal((await hook()).code,200);
  assert.equal((await hook()).code,200);
  assert.equal(calls,1);
  assert.equal(db.prepare("SELECT status FROM platform_pay_attempts").pluck().get(),'paid');
});

test('F07 failed owned receipt rolls back effects, keeps pending admission and applies once on retry',async t=>{
  const db=dbFor(t);
  db.exec("CREATE TABLE communication_deliveries(organisation_id,provider,provider_id,channel,account_scope); INSERT INTO communication_deliveries VALUES ('a','telnyx','message','sms','tenant:a'); CREATE TABLE effect (value)");
  const {app,post}=routes();
  let fault=true, notices=0;
  installTenantIntegrationWebhooks(app,{db,credentials:()=>({sms:{public_key:'synthetic'}}),verifyTelnyx:()=>true,
    receipt:(provider,id,message,state,defer)=>{db.prepare('INSERT INTO effect VALUES (?)').run(state);defer(()=>notices++);if(fault)throw new Error('Synthetic private details')},
  });
  const hook=org=>post('/api/webhooks/communications/telnyx/:organisationId',{params:{organisationId:org},
    body:{data:{id:'event',event_type:'message.finalized',payload:{id:'message',to:[{status:'delivered'}]}}}});
  assert.equal((await hook('b')).body.routed,false);
  assert.equal((await hook('a')).code,503);
  assert.equal(db.prepare('SELECT count(*) FROM effect').pluck().get(),0);
  assert.equal(db.prepare('SELECT applied FROM integration_tenant_receipt_events').pluck().get(),0);
  assert.equal(notices,0);
  fault=false;
  assert.equal((await hook('a')).code,200);
  assert.equal((await hook('a')).code,200);
  assert.equal(db.prepare('SELECT count(*) FROM effect').pluck().get(),1);
  assert.equal(notices,1);
});

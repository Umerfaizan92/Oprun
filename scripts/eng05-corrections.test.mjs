import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { get } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createTenantTransports } from '../src/integration-transports.js';
import { createPlatformPay } from '../src/platform-pay.js';
import { startServer } from './test-server.mjs';

test('production IPC harness exercises configured callback host checks', async t => {
  const server = await startServer({ NODE_ENV:'production', PUBLIC_BASE_URL:'https://registry.example.test' });
  t.after(server.stop);
  assert.equal((await server.call('GET','/healthz')).status,200);
  for (const path of ['/api/saas/integrations/oauth/youtube/callback','/api/tiktok/callback']) {
    const denied = await server.call('GET',path);
    assert.equal(denied.status,400);
    assert.equal(denied.json.error,'Untrusted callback host.');
    // Fetch controls Host itself. Use the native client to send the configured fixture host.
    const accepted = await new Promise((resolve,reject)=>{
      get(server.base+path,{headers:{host:'registry.example.test'}},response=>{
        response.resume();
        resolve(response.statusCode);
      }).on('error',reject);
    });
    assert.equal(accepted,path.includes('/saas/')?303:503);
  }
});

for (const [name, ipc, token, port] of [
  ['no IPC',false,'a'.repeat(64),'0'],
  ['no token',true,undefined,'0'],
  ['invalid token',true,'invalid','0'],
  ['noncanonical port',true,'a'.repeat(64),'00'],
]) {
  test(`ordinary startup with ${name} does not emit harness readiness`, async t => {
    const temp = mkdtempSync(join(tmpdir(),'eng05-start-'));
    const child = spawn(process.execPath,['src/server.js'],{
      stdio:['ignore','pipe','pipe',...(ipc?['ipc']:[])],
      env:{PATH:process.env.PATH,HOME:temp,TMPDIR:temp,PORT:port,SUPERPRO_SKIP_DOTENV:'1',
        NODE_ENV:'production',DATABASE_PATH:join(temp,'db.sqlite'),UPLOAD_DIR:join(temp,'uploads'),
        ...(token?{OPRUN_TEST_READINESS:token}:{})},
    });
    const closed = new Promise(resolve=>child.once('close',resolve));
    t.after(async()=>{child.kill(); await closed; rmSync(temp,{recursive:true,force:true});});
    const messages=[];
    child.on('message',message=>messages.push(message));
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('ordinary startup timed out')),12000);
      let output='';
      child.stdout.on('data',chunk=>{
        output+=chunk;
        if(output.includes('Oprun backend running')){clearTimeout(timer);resolve();}
      });
      child.stderr.resume();
      child.once('close',code=>{clearTimeout(timer);reject(new Error(`ordinary startup exited ${code}`));});
    });
    assert.deepEqual(messages,[]);
  });
}

test('owned messaging uses only subscriber identifiers and platform transport remains explicit', () => {
  const base={TELNYX_API_KEY:'platform',TELNYX_VERIFY_PROFILE_ID:'platform-verify',
    TELNYX_CONNECTION_ID:'platform-connection',TELNYX_AI_ASSISTANT_ID:'platform-assistant',
    TELNYX_MESSAGING_PROFILE_ID:'platform-messaging',TELNYX_PUBLIC_KEY:'platform-public',
    ENQUIRY_SMS_FROM:'platform-sender',ENQUIRY_SMS_MESSAGING_PROFILE_ID:'platform-enquiry'};
  const db={prepare:()=>({get:()=>({status:'connected',settings_json:'{"tenant_transport":true,"token_bundle":"fixture"}'})})};
  let sms={api_key:'owner-key',number:'+61400000000'};
  const service=createTenantTransports({db,runtime:{decryptBundle:()=>({sms})}});
  const own=service.environment('workspace',base);
  assert.equal(own.TELNYX_API_KEY,'owner-key');
  for(const key of ['VERIFY_PROFILE_ID','CONNECTION_ID','AI_ASSISTANT_ID']){
    assert.equal(own['TELNYX_'+key],undefined);
  }
  assert.equal(own.TELNYX_MESSAGING_PROFILE_ID,'');
  assert.equal(own.TELNYX_PUBLIC_KEY,'');
  assert.equal(own.ENQUIRY_SMS_FROM,undefined);
  assert.equal(own.ENQUIRY_SMS_MESSAGING_PROFILE_ID,undefined);
  sms={...sms,number:'Shop'};
  assert.equal(service.environment('workspace',base).TELNYX_FROM_NUMBER,'');
  sms={...sms,messaging_profile_id:'owner-profile',public_key:'owner-public'};
  assert.equal(service.environment('workspace',base).TELNYX_MESSAGING_PROFILE_ID,'owner-profile');
  assert.equal(service.environment('workspace',base).TELNYX_PUBLIC_KEY,'owner-public');
  assert.equal(service.environment('workspace',base).TELNYX_FROM_NUMBER,'Shop');
  assert.equal(service.environment('platform',base),base);
});

for (const provider of ['stripe','square']) {
  test(`${provider} concurrent verified attempts preserve one settlement and one durable operator review`, async t => {
    const temp=mkdtempSync(join(tmpdir(),'eng05-pay-'));
    const filename=join(temp,'review.sqlite');
    const db=new Database(filename);
    t.after(()=>{if(db.open)db.close();rmSync(temp,{recursive:true,force:true});});
    db.exec(`CREATE TABLE platform_invoices(id TEXT PRIMARY KEY, organisation_id TEXT, number TEXT,
      total_cents INTEGER,status TEXT,payment_ref TEXT);
      INSERT INTO platform_invoices VALUES ('invoice','org','FIXTURE-1',1200,'sent',NULL);
      CREATE TABLE IF NOT EXISTS organisations(id TEXT PRIMARY KEY); INSERT OR IGNORE INTO organisations VALUES ('org')`);
    let settlements=0;
    const settle=async(id,{reference})=>{
      await new Promise(resolve=>setImmediate(resolve));
      settlements+=db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=? AND status='sent'").run(reference,id).changes;
    };
    const pay=createPlatformPay({db,env:{PUBLIC_BASE_URL:'https://billing.example.test'},settle,
      runtime:{decryptBundle:JSON.parse}});
    const config=provider==='stripe'?{secret_key:'sk_test_fixture',webhook_secret:'synthetic-test-signature'}:
      {location_id:'fixture-location',signature_key:'synthetic-test-signature'};
    db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,'now')")
      .run(provider,JSON.stringify({v:config}));
    const path='/api/webhooks/payments/platform-'+provider;
    let handle;
    pay.install({get(){},post(route,...handlers){if(route===path)handle=handlers.at(-1);},put(){}},{requireAdmin(){}});
    const credentialVersion=createHash('sha256').update(JSON.stringify({v:config})).digest('hex');
    for(const id of ['one','two']){
      db.prepare("INSERT INTO platform_pay_attempts VALUES (?,'invoice',?,?,'created',NULL,'now')").run(id,provider,id);
      // db239b49: settlement needs the tenant and credential binding written when the checkout was created.
      db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)').run(id,'org',credentialVersion);
    }
    const send=async(id,amount=1200)=>{
      const body=provider==='stripe'?{livemode:false,type:'checkout.session.completed',data:{object:{
        id,client_reference_id:'invoice',payment_intent:'payment-'+id,payment_status:'paid',currency:'aud',amount_total:amount,
      }}}:{data:{object:{payment:{id:'payment-'+id,order_id:id,location_id:'fixture-location',
        status:'COMPLETED',amount_money:{currency:'AUD',amount}}}}};
      const raw=JSON.stringify(body),stamp=Math.floor(Date.now()/1000);
      const signature=createHmac('sha256','synthetic-test-signature')
        .update(provider==='stripe'?`${stamp}.${raw}`:'https://billing.example.test'+path+raw)
        .digest(provider==='stripe'?'hex':'base64');
      const res={code:200,status(code){this.code=code;return this;},json(){}};
      await handle({body,rawBody:raw,get:()=>provider==='stripe'?`t=${stamp},v1=${signature}`:signature},res);
      assert.equal(res.code,200);
    };
    await send('two',1199);
    assert.deepEqual(pay.attentionItems(),[]);
    await Promise.all([send('one'),send('two'),send('two')]);
    const invoice=db.prepare('SELECT * FROM platform_invoices').get();
    const items=pay.attentionItems();
    assert.equal(settlements,1);
    assert.equal(invoice.total_cents,1200);
    assert.equal(items.length,1);
    assert.equal(items[0].org,'org');
    assert.equal(items[0].invoice_id,'invoice');
    assert.notEqual(invoice.payment_ref.split(' ').at(-1),'payment-'+items[0].attempt_id);
    await send(items[0].attempt_id);
    assert.deepEqual(pay.attentionItems(),items);
    assert.deepEqual(db.prepare('SELECT * FROM platform_invoices').get(),invoice);
    db.close();
    const reopened=new Database(filename,{readonly:true});
    try {
      assert.equal(reopened.prepare("SELECT count(*) FROM platform_pay_attempts WHERE status='review'").pluck().get(),1);
      assert.deepEqual(reopened.prepare('SELECT * FROM platform_invoices').get(),invoice);
    } finally {reopened.close();}
  });
}

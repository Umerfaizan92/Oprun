import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { createPlatformPay } from '../src/platform-pay.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

function fixture(provider, fetchImpl) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); INSERT INTO organisations VALUES ('org','Fixture Business','Fixture Business');
    CREATE TABLE platform_invoices(id TEXT PRIMARY KEY,organisation_id TEXT,number TEXT,total_cents INTEGER,status TEXT,payment_ref TEXT);
    INSERT INTO platform_invoices VALUES ('invoice','org','INV',1000,'sent',NULL);
    CREATE TABLE users(id TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT);`);
  const payments = () => createPlatformPay({db, env:{PUBLIC_BASE_URL:'https://fixture.example.test'},
    runtime:{decryptBundle:JSON.parse}, fetchImpl, settle: () => { throw new Error('Must not settle'); }});
  const pay = payments();
  const credentials = provider === 'stripe' ? {secret_key:'sk_test_fixture',webhook_secret:'fixture-signature'}
    : {access_token:'fixture-access',signature_key:'fixture-signature',location_id:'LOCATION'};
  const set = (config, enabled = 1) => db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,?,?,'now') ON CONFLICT(provider) DO UPDATE SET enabled=excluded.enabled,config_enc=excluded.config_enc")
    .run(provider, enabled, JSON.stringify({v:config}));
  set(credentials);
  db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES ('zeller',1,?,'now')")
    .run(JSON.stringify({v:{payment_link_url:'https://fallback.example.test'}}));
  return {db,pay,payments,credentials,set,inv:db.prepare("SELECT * FROM platform_invoices").get()};
}

for (const provider of ['stripe','square']) {
  test(`${provider} holds lost responses, interrupted commands and receipt rollback`, async () => {
    for (const mode of ['lost','receipt','interrupted','rotation']) {
      let requests=0, complete;
      const f = fixture(provider, async () => {
        requests++;
        if (mode==='lost') throw new Error('fixture disconnect');
        if (mode==='interrupted' || mode==='rotation') await new Promise(resolve => { complete=resolve; });
        return {ok:true,json:async()=>({id:'checkout',url:'https://checkout.example.test',payment_link:{url:'https://checkout.example.test',order_id:'order'}})};
      });
      try {
        if (mode==='receipt') f.db.exec("CREATE TRIGGER fixture_failed_receipt BEFORE INSERT ON platform_pay_attempts BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
        const first=f.pay.start(f.inv,'fixture','auto');
        if (complete) {
          if (mode==='rotation') f.set({...f.credentials,rotated:true});
          assert.equal((await f.payments().start(f.inv,'fixture','zeller')).uncertain,true);
          if (mode==='interrupted') {
            const snapshot = f.db.serialize();
            const reopened = new Database(snapshot);
            try {
              const resumed = createPlatformPay({db:reopened,env:{},runtime:{decryptBundle:JSON.parse},fetchImpl:async()=>{throw new Error('No dispatch on restart');}});
              assert.equal((await resumed.start(f.inv,'fixture',provider)).uncertain,true);
            } finally { reopened.close(); }
            f.set(f.credentials,0);
          }
          complete();
        }
        assert.equal((await first).uncertain,true,mode);
        assert.equal((await f.payments().start(f.inv,'fixture','zeller')).uncertain,true);
        assert.equal(requests,1);
        assert.equal(f.db.prepare("SELECT COUNT(*) n FROM platform_pay_attempts").get().n,0);
        assert.equal(f.db.prepare("SELECT status FROM platform_invoices").get().status,'sent');
      } finally { f.db.close(); }
    }
  });
}

test('a lost client response cannot create another public checkout', async () => {
  let requests = 0;
  const f = fixture('stripe', async () => {
    requests++;
    return {ok:true,json:async()=>({id:'checkout',url:'https://checkout.example.test'})};
  });
  try {
    assert.equal((await f.pay.start(f.inv,'fixture','stripe',{single:true})).ok,true);
    assert.equal((await f.payments().start(f.inv,'fixture','zeller',{single:true})).uncertain,true);
    assert.equal(requests,1);
  } finally { f.db.close(); }
});

test('SEC-02 successor refuses settlement on historically unbound Stripe and Square attempts', async () => {
  for (const provider of ['stripe','square']) {
    const f=fixture(provider, async()=>{throw new Error('Provider access excluded');});
    try {
      f.db.prepare("INSERT INTO platform_pay_attempts VALUES ('attempt','invoice',?,'checkout','created',NULL,'now')").run(provider);
      const routes=new Map();
      f.pay.install({get(){},put(){},post(url,...fns){routes.set(url,fns.at(-1));}},{});
      const url='/api/webhooks/payments/platform-'+provider;
      const body=provider==='stripe'
        ? {livemode:false,type:'checkout.session.completed',data:{object:{id:'checkout',client_reference_id:'invoice',currency:'aud',amount_total:1000,payment_status:'paid'}}}
        : {data:{object:{payment:{id:'payment',order_id:'checkout',location_id:'LOCATION',status:'COMPLETED',amount_money:{currency:'AUD',amount:1000}}}}};
      const rawBody=JSON.stringify(body), ts=Math.floor(Date.now()/1000);
      const sig=provider==='stripe'
        ? 't='+ts+',v1='+createHmac('sha256','fixture-signature').update(ts+'.'+rawBody).digest('hex')
        : createHmac('sha256','fixture-signature').update('https://fixture.example.test'+url+rawBody).digest('base64');
      const res={code:200,status(code){this.code=code;return this;},json(){}};
      await routes.get(url)({body,rawBody,get:()=>sig},res);
      assert.equal(res.code,200);
      assert.equal(f.db.prepare('SELECT status FROM platform_invoices').get().status,'sent');
      assert.equal(f.db.prepare('SELECT status FROM platform_pay_attempts').get().status,'created');
    } finally { f.db.close(); }
  }
});

test('founder can append immutable custody notes but subscriber cannot read or decide', async t => {
  const s=await startServer();
  t.after(()=>s.stop());
  const owner=await seedOwner(s);
  const db=new Database(s.dbPath);
  t.after(()=>db.close());
  db.prepare("INSERT INTO platform_checkout_holds VALUES ('fixture',?,'stripe','fingerprint','now')").run(owner.org);
  const root='/api/operator/platform/payment-custody', url=root+'/checkout%3Afixture/notes';
  const note={key:randomUUID(),evidence_ref:'CASE-123',disposition:'uncertain_execution'};
  const admin={'x-admin-key':s.adminKey};
  assert.ok([401,403].includes((await s.call('GET',root,{cookie:owner.cookie})).status));
  assert.ok([401,403].includes((await s.call('POST',url,{cookie:owner.cookie,body:note})).status));
  const calls=await Promise.all([1,2].map(()=>s.call('POST',url,{headers:admin,body:note})));
  assert.deepEqual(calls.map(r=>r.status),[200,200]);
  assert.equal((await s.call('POST',url,{headers:admin,body:{...note,evidence_ref:'CASE-456'}})).status,409);
  assert.equal((await s.call('GET',root+'/checkout%3Afixture',{headers:admin})).json.notes.length,1);
  assert.equal((await s.call('GET',root,{headers:admin})).json.holds[0].credential_version,undefined);
  assert.throws(()=>db.exec('DELETE FROM platform_custody_notes'),/immutable/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM platform_checkout_holds').get().n,1);
});

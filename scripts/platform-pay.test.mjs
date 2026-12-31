import https from "node:https";
import {EventEmitter} from "node:events";
import dns from "node:dns/promises";
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createPlatformPay } from '../src/platform-pay.js';

function setup(fetchImpl) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT, display_name TEXT); INSERT INTO organisations VALUES ('o1','Acme Cleaning','Acme');
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT); CREATE TABLE memberships (organisation_id TEXT, user_id TEXT, role TEXT); INSERT INTO users VALUES ('u1','owner@acme.test'); INSERT INTO memberships VALUES ('o1','u1','owner');
    CREATE TABLE platform_invoices (id TEXT PRIMARY KEY, organisation_id TEXT, number TEXT, total_cents INTEGER, status TEXT);
    INSERT INTO platform_invoices VALUES ('i1','o1','SP-2026-0001',5390,'sent');`);
  const settled = [];
  const pay = createPlatformPay({ db, env: { PUBLIC_BASE_URL: 'https://x.test' }, runtime: { encryptBundle: (o) => o, decryptBundle: (s) => (typeof s === 'string' ? JSON.parse(s) : s) }, settle: async (id, x) => { settled.push([id, x]); return {}; }, fetchImpl });
  const put = (provider, enabled, values) => { const routes = {}; };
  return { db, pay, settled };
}
const seal = (o) => JSON.stringify({ v: o });
function configure(db, provider, enabled, cfg, position) { db.prepare(`INSERT INTO platform_pay_providers (provider,enabled,config_enc,position,updated_at) VALUES (?,?,?,?,?)`).run(provider, enabled ? 1 : 0, seal(cfg), position, new Date().toISOString()); }
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const inv = { id: 'i1', organisation_id: 'o1', number: 'SP-2026-0001', total_cents: 5390 };

test('the pay link is private and stable', () => {
  const { pay } = setup(async () => json(200, {}));
  const a = pay.payUrl(inv), b = pay.payUrl(inv);
  assert.equal(a, b); assert.match(a, /^https:\/\/x\.test\/pay\/[A-Za-z0-9_-]{40,}$/);
});
test("PayPal authentication failure conservatively holds checkout", async () => {
  const calls = [];
  const { db, pay } = setup(async url => { calls.push(String(url)); return json(500, {error:"down"}); });
  configure(db,"paypal",true,{client_id:"client",client_secret:"secret"},0);
  configure(db,"zeller",true,{payment_link_url:"https://pay.zeller.test/abc"},1);
  assert.deepEqual(await pay.start(inv,"tok","auto"),{ok:false,uncertain:true});
  assert.equal(calls.length,1);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_checkout_holds").get().c,1);
  assert.deepEqual(await pay.start(inv,"tok","zeller"),{ok:false,uncertain:true});
});
test("uncertain PayPal order creation prevents another checkout", async () => {
  const calls = [];
  const { db, pay } = setup(async url => { calls.push(String(url)); if(calls.length===1)return json(200,{access_token:"synthetic-token"}); throw new Error("Uncertain provider response"); });
  configure(db,"paypal",true,{client_id:"client",client_secret:"secret"},0);
  configure(db,"zeller",true,{payment_link_url:"https://pay.zeller.test/abc"},1);
  assert.deepEqual(await pay.start(inv,"tok","auto"),{ok:false,uncertain:true});
  assert.equal(calls.length,2);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_checkout_holds").get().c,1);
  assert.deepEqual(await pay.start(inv,"tok","auto"),{ok:false,uncertain:true});
  assert.equal(calls.length,2);
});

// db239b49: a failed Stripe or Square checkout may still exist at the provider, so it is held as uncertain
// and no second provider is opened for the same invoice (no duplicate payment pages).
test('a failed guarded provider is held as uncertain and never fails over', async () => {
  const calls = [];
  const { db, pay } = setup(async (url) => { calls.push(String(url)); if (new URL(String(url)).origin === 'https://api.stripe.com') return json(500, { error: { message: 'down' } }); return json(200, {}); });
  configure(db, 'stripe', true, { secret_key: 'sk_test_' + 'a'.repeat(20), webhook_secret: 'whsec_' + 'a'.repeat(20) }, 0);
  configure(db, 'zeller', true, { payment_link_url: 'https://pay.zeller.test/abc' }, 1);
  const r = await pay.start(inv, 'tok', 'auto');
  assert.equal(r.ok, false); assert.equal(r.uncertain, true);
  assert.equal(calls.some((u) => new URL(u).origin !== 'https://api.stripe.com'), false, 'no other provider is called');
  assert.deepEqual(await pay.start(inv, 'tok', 'zeller'), { ok: false, uncertain: true }, 'the hold blocks a second checkout');
});
test('Stripe is asked for the exact invoice total in AUD, falling back to card only if direct debit is not enabled', async () => {
  const bodies = [];
  const { db, pay } = setup(async (url, init) => { bodies.push(String(init?.body || '')); if (bodies.length === 1) return json(400, { error: { message: 'The payment method type au_becs_debit is invalid' } }); return json(200, { id: 'cs_1', url: 'https://checkout.stripe.test/c/cs_1' }); });
  configure(db, 'stripe', true, { secret_key: 'sk_test_' + 'a'.repeat(20), webhook_secret: 'whsec_' + 'a'.repeat(20) }, 0);
  const r = await pay.start(inv, 'tok', 'stripe'); assert.equal(r.url, 'https://checkout.stripe.test/c/cs_1');
  assert.match(bodies[1], /unit_amount%5D=5390|unit_amount\]=5390|unit_amount%5D=5390/); assert.match(bodies[1], /currency%5D=aud|currency\]=aud/);
  assert.ok(!bodies[1].includes('au_becs_debit'));
});
test('a provider that is switched off or half set up is never offered', async () => {
  const { db, pay } = setup(async () => json(200, {}));
  configure(db, 'stripe', false, { secret_key: 'sk_test_' + 'a'.repeat(20), webhook_secret: 'whsec_' + 'a'.repeat(20) }, 0);
  configure(db, 'paypal', true, { client_id: 'only-id' }, 1);
  assert.deepEqual(pay.methodsFor(inv), []);
  assert.equal((await pay.start(inv, 'tok', 'auto')).ok, false);
});
test('bank transfer is offered once its details are complete', () => {
  const { db, pay } = setup(async () => json(200, {}));
  configure(db, 'bank', true, { account_name: 'A', bsb: '066123', account_number: '12345678' }, 4);
  assert.deepEqual(pay.methodsFor(inv).map((m) => m.id), ['bank']);
});

for (const [name,url,addresses,allowed] of [
  ["public","https://pay.zeller.test/abc",[{address:"8.8.8.8",family:4}],true],
  ["private IPv4","https://127.0.0.1/abc",[],false],
  ["private IPv6","https://[::1]/abc",[],false],
  ["credentials","https://user:pass@pay.zeller.test/abc",[],false],
  ["insecure","http://pay.zeller.test/abc",[],false],
  ["alternate port","https://pay.zeller.test:8443/abc",[],false],
  ["mixed DNS","https://pay.zeller.test/abc",[{address:"8.8.8.8",family:4},{address:"127.0.0.1",family:4}],false],
  ["unresolved","https://pay.zeller.test/abc",[],false]
]) {
  test("Zeller checkout validates public destinations: "+name,async t=>{
    const lookup=t.mock.method(dns,"lookup",async()=>addresses);
    const {db,pay,settled}=setup(async()=>{throw new Error("Unexpected external request");});
    try {
      configure(db,"zeller",true,{payment_link_url:url},0);
      const result=await pay.start(inv,"tok","zeller");
      assert.equal(result.ok,allowed);
      if(allowed){assert.equal(result.url,url);assert.equal(lookup.mock.callCount(),1);}
      else assert.equal(result.url,undefined);
      assert.equal(settled.length,0);
      assert.equal(db.prepare("SELECT status FROM platform_invoices WHERE id=?").get(inv.id).status,"sent");
    } finally {db.close();}
  });
}

for(const [name,status,privateHost,expected] of [
  ["success",200,false,200],["redirect",302,false,502],["unauthorised",401,false,502],["forbidden",403,false,502],["missing",404,false,502],["rate limited",429,false,502],["unavailable",503,false,502],["private destination",200,true,502]
]){
  test("Zeller verification endpoint: "+name,async t=>{
    t.mock.method(dns,"lookup",async()=>[{address:privateHost?"127.0.0.1":"8.8.8.8",family:4}]);
    const request=t.mock.method(https,"request",(options,callback)=>{
      const req=new EventEmitter();
      req.end=()=>queueMicrotask(()=>{
        const res=new EventEmitter();
        res.statusCode=status;
        res.headers=status===302?{location:"https://127.0.0.1/"}:{};
        res.complete=false;
        res.destroy=()=>res.emit("close");
        callback(res);
        res.complete=true;
        res.emit("end");
      });
      return req;
    });
    const {db,pay}=setup(async()=>{throw new Error("Unexpected external request");});
    try{
      configure(db,"zeller",true,{payment_link_url:"https://pay.zeller.test/abc"},0);
      const routes=new Map();
      pay.install({get(){},put(){},post(url,...fns){routes.set(url,fns.at(-1));}},{requireAdmin:()=>{}});
      let code=200,body;
      const res={status(value){code=value;return this;},json(value){body=value;return this;}};
      await routes.get("/api/admin/platform-pay/:provider/test")({params:{provider:"zeller"}},res);
      assert.equal(code,expected);
      assert.equal(body.ok,expected===200);
      assert.equal(request.mock.callCount(),privateHost?0:1);

      if(!privateHost){
        const [options]=request.mock.calls[0].arguments;
        assert.equal(options.hostname,"8.8.8.8");
        assert.equal(options.headers.host,"pay.zeller.test");
        assert.equal(options.servername,"pay.zeller.test");
        assert.equal(options.path,"/abc");
        assert.equal(options.method,"GET");
        assert.equal(options.rejectUnauthorized,true);
        assert.equal(options.lookup,undefined);

        assert.equal(options.checkServerIdentity("8.8.8.8",{
          subjectaltname:"DNS:pay.zeller.test"
        }),undefined);

        assert.ok(options.checkServerIdentity("8.8.8.8",{
          subjectaltname:"DNS:wrong.example"
        }) instanceof Error);
      }
    }finally{db.close();}
  });
}

for(const [name,column,value] of [["amount","total_cents",9999],["organisation","organisation_id","o2"],["cancelled","status","cancelled"],["settled","status","paid"],["invoice number","number","CHANGED"]]){
  for(const timing of ["before","during"]){
    test("Checkout authority changes: "+name+" "+timing,async()=>{
      let calls=0;
      const {db,pay,settled}=setup(async()=>{
        calls++;
        if(timing==="during")change();
        return json(200,{id:"cs_authority",url:"https://checkout.stripe.test/c/authority"});
      });
      const change=()=>db.prepare(`UPDATE platform_invoices SET ${column}=? WHERE id=?`).run(value,inv.id);
      try{
        configure(db,"stripe",true,{secret_key:"sk_test_"+"a".repeat(20),webhook_secret:"whsec_"+"a".repeat(20)},0);
        if(timing==="before")change();
        assert.deepEqual(await pay.start(inv,"tok","stripe"),{ok:false,uncertain:true});
        assert.equal(calls,timing==="before"?0:1);
        assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_checkout_holds").get().c,timing==="before"?0:1);
        assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_pay_attempts").get().c,0);
        assert.equal(settled.length,0);
      }finally{db.close();}
    });
  }
}
test("Checkout authority changes: provider revoked during dispatch",async()=>{
  const {db,pay,settled}=setup(async()=>{
    db.prepare("UPDATE platform_pay_providers SET enabled=0 WHERE provider=?").run("stripe");
    return json(200,{id:"cs_revoked",url:"https://checkout.stripe.test/c/revoked"});
  });
  try{
    configure(db,"stripe",true,{secret_key:"sk_test_"+"a".repeat(20),webhook_secret:"whsec_"+"a".repeat(20)},0);
    assert.deepEqual(await pay.start(inv,"tok","stripe"),{ok:false,uncertain:true});
    assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_checkout_holds").get().c,1);
    assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_pay_attempts").get().c,0);
    assert.equal(settled.length,0);
  }finally{db.close();}
});

for(const provider of ["stripe","paypal"]){
  for(const change of ["amount","cancelled","classification","revoked","credentials"]){
    test("Inter-request authority: "+provider+" "+change,async()=>{
      const calls=[];
      const {db,pay,settled}=setup(async url=>{
        calls.push(String(url));
        if(calls.length!==1)throw new Error("Unexpected second provider request");
        if(change==="amount")db.prepare("UPDATE platform_invoices SET total_cents=? WHERE id=?").run(9999,inv.id);
        if(change==="cancelled")db.prepare("UPDATE platform_invoices SET status=? WHERE id=?").run("cancelled",inv.id);
        if(change==="classification")db.prepare("INSERT INTO organisation_test_mode(organisation_id,created_by,purpose,created_at) VALUES (?,?,?,?)").run(inv.organisation_id,"fixture","classification change",new Date().toISOString());
        if(change==="revoked")db.prepare("UPDATE platform_pay_providers SET enabled=0 WHERE provider=?").run(provider);
        if(change==="credentials")db.prepare("UPDATE platform_pay_providers SET config_enc=? WHERE provider=?").run(seal({...credentials,rotated:true}),provider);
        return provider==="paypal"?json(200,{access_token:"fixture-token"}):json(400,{error:{message:"The payment method type au_becs_debit is invalid"}});
      });
      const credentials=provider==="paypal"?{client_id:"fixture-client",client_secret:"fixture-secret"}:{secret_key:"sk_test_"+"a".repeat(20),webhook_secret:"whsec_"+"a".repeat(20)};
      try{
        configure(db,provider,true,credentials,0);
        assert.deepEqual(await pay.start(inv,"tok",provider,{single:true}),{ok:false,uncertain:true});
        assert.equal(calls.length,1);
        assert.ok(calls[0].includes(provider==="paypal"?"/oauth2/token":"/checkout/sessions"));
        assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_checkout_holds").get().c,1);
        assert.equal(db.prepare("SELECT COUNT(*) c FROM platform_pay_attempts").get().c,0);
        assert.equal(settled.length,0);
      }finally{db.close();}
    });
  }
}

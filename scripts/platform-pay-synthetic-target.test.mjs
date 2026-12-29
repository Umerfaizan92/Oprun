import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
// CENTRAL-277 F02: platform Stripe and Square events never intake, settle or change failure state for an invoice whose target
// workspace is synthetic, unknown or unreadable. A genuine workspace still settles, and signatures are still required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import Database from 'better-sqlite3';
import { createPlatformPay } from '../src/platform-pay.js';
import { ensureTestModeTable } from '../src/workspace-class.js';

test('synthetic, unknown and reclassified targets take no intake, settlement or failure-state change; genuine ones settle', async () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE platform_invoices (id TEXT PRIMARY KEY, organisation_id TEXT, number TEXT, total_cents INTEGER, status TEXT, payment_ref TEXT);
      CREATE TABLE users(id TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT);
      CREATE TABLE organisations(id TEXT PRIMARY KEY); INSERT INTO organisations VALUES ('org-real'),('org-test'),('org-late');`);
    ensureTestModeTable(db);
    const markTest = (org) => db.prepare(`INSERT OR IGNORE INTO organisation_test_mode(organisation_id,created_by,purpose,created_at) VALUES (?,'test','fixture',?)`).run(org, new Date().toISOString());
    markTest('org-test');
    let external, settlements = 0;
    const base = 'https://billing.example.test', stripeConfig = { secret_key: 'sk_test_fixture', webhook_secret: 'fixture-stripe-signing' }, squareConfig = { access_token: 'fixture', location_id: 'LOCATION', signature_key: 'fixture-square-signing' };
    const pay = createPlatformPay({ db, env: { PUBLIC_BASE_URL: base }, runtime: { decryptBundle: JSON.parse },
      async settle(id, { reference, authorizeSettlement }) { if (authorizeSettlement && authorizeSettlement() !== true) throw Object.assign(new Error('x'), { code: 'PAYMENT_AUTHORITY_CHANGED' }); settlements += db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=? AND status='sent'").run(reference, id).changes; },
      async fetchImpl() { return { ok: true, json: async () => ({ id: external, url: base, payment_link: { url: base, order_id: external } }) }; } });
    const cfg = db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,'now')");
    cfg.run('stripe', JSON.stringify({ v: stripeConfig })); cfg.run('square', JSON.stringify({ v: squareConfig }));
    const handlers = new Map(); pay.install({ get() {}, put() {}, post(url, ...fns) { handlers.set(url, fns.at(-1)); } }, {});
    const hook = async (provider, invId, ext, payId, amount, { type = 'checkout.session.completed', status = 'paid', sign = true } = {}) => {
      const stripe = provider === 'stripe', url = '/api/webhooks/payments/platform-' + provider;
      const body = stripe ? { livemode: false, type, data: { object: { id: ext, payment_intent: payId, client_reference_id: invId, currency: 'aud', amount_total: amount, payment_status: status } } }
        : { data: { object: { payment: { id: payId, order_id: ext, status: 'COMPLETED', location_id: 'LOCATION', amount_money: { currency: 'AUD', amount } } } } };
      const rawBody = JSON.stringify(body), ts = Math.floor(Date.now() / 1000);
      const sig = stripe ? 't=' + ts + ',v1=' + createHmac('sha256', stripeConfig.webhook_secret).update(ts + '.' + rawBody).digest('hex') : createHmac('sha256', squareConfig.signature_key).update(base + url + rawBody).digest('base64');
      const res = { code: 200, status(c) { this.code = c; return this; }, json() {} };
      await handlers.get(url)({ body, rawBody, get: () => (sign ? sig : 'bad') }, res); return res.code;
    };
    const intakeTables = () => db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'platform_payment%'`).all().map((t) => t.name);
    const snapshot = (id) => JSON.stringify([db.prepare('SELECT * FROM platform_invoices WHERE id=?').get(id), db.prepare('SELECT status,error FROM platform_pay_attempts WHERE invoice_id=? ORDER BY id').all(id), intakeTables().map((t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n)]);
    for (const provider of ['stripe', 'square']) {
      for (const org of ['org-test', 'org-ghost', 'org-late', 'org-real']) {
        const id = `${provider}-${org}`, inv = { id, organisation_id: org, number: id, total_cents: 1000 };
        db.prepare("INSERT INTO platform_invoices (id,organisation_id,number,total_cents,status,payment_ref) VALUES (?,?,?,?,'sent',NULL)").run(id, org, id, 1000);
        external = `${id}-co`;
        if (["org-test","org-ghost"].includes(org) || (org==="org-late" && provider==="square")) {
          assert.deepEqual(await pay.start(inv,"synthetic",provider),{ok:false,uncertain:true});
          assert.equal(db.prepare("SELECT COUNT(*) n FROM platform_pay_attempts WHERE invoice_id=?").get(id).n,0);
          assert.equal(db.prepare("SELECT COUNT(*) n FROM platform_checkout_holds WHERE invoice_id=?").get(id).n,0);
          db.prepare("INSERT INTO platform_pay_attempts(id,invoice_id,provider,external_id,status,created_at) VALUES (?,?,?,?,?,?)").run(id+"-historical",id,provider,external,"created",new Date().toISOString());
        } else {
          assert.equal((await pay.start(inv,"synthetic",provider)).ok,true);
        }
        if (org === 'org-late') markTest('org-late'); // the workspace becomes synthetic after the checkout was created
        const before = snapshot(id);
        if (provider === 'stripe') assert.equal(await hook(provider, id, external, `${id}-pi`, 1000, { type: 'checkout.session.async_payment_failed', status: 'unpaid' }), 200);
        assert.equal(await hook(provider, id, external, `${id}-pay`, 1000), 200);
        const after = db.prepare('SELECT status FROM platform_invoices WHERE id=?').get(id).status;
        if (org === 'org-real') { assert.equal(after, 'paid', 'a genuine workspace still settles'); continue; }
        assert.equal(after, 'sent'); assert.equal(snapshot(id), before, `${org}: no intake, settlement or failure-state change`);
      }
      assert.equal(await hook(provider, `${provider}-org-real`, 'x', 'y', 1000, { sign: false }), 400, 'a bad signature is still refused');
    }
    assert.equal(settlements, 2, 'only the two genuine invoices settled');
  } finally { db.close(); }
});

for (const scenario of ["valid","amount","currency","order","revoked","unbound","concurrent","precommit","postcommit","metadata","reference","unknown"]) {
  test("PayPal capture enforces exact settlement authority: "+scenario, async () => {
    const directory = mkdtempSync(join(tmpdir(),"oprun-paypal-"));
    const databasePath = join(directory,"payment.sqlite");
    let db = new Database(databasePath);
    let second = null;
    try {
      db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); INSERT INTO organisations VALUES ("org-real","Acme Cleaning","Acme"); CREATE TABLE users(id TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT); CREATE TABLE platform_invoices(id TEXT PRIMARY KEY,organisation_id TEXT,number TEXT,total_cents INTEGER,status TEXT,payment_ref TEXT);` .replaceAll(String.fromCharCode(34),String.fromCharCode(39)));
      ensureTestModeTable(db);
      const inv={id:"invoice-1",organisation_id:"org-real",number:"INV-1",total_cents:5390,status:"sent"};
      db.prepare("INSERT INTO platform_invoices VALUES (?,?,?,?,?,NULL)").run(inv.id,inv.organisation_id,inv.number,inv.total_cents,inv.status);
      let captures=0,settlements=0,settlementCalls=0;
      const options={db,env:{PUBLIC_BASE_URL:"https://billing.example.test"},runtime:{decryptBundle:JSON.parse},async settle(id,{reference,authorizeSettlement}){assert.equal(authorizeSettlement(),true); settlementCalls++; if(scenario==="precommit" && settlementCalls===1)throw new Error("Interrupted before commit"); settlements+=db.prepare(`UPDATE platform_invoices SET status=?,payment_ref=? WHERE id=? AND status=?`).run("paid",reference,id,"sent").changes; if(scenario==="postcommit" && settlementCalls===1)throw new Error("Receipt interrupted after commit");},async fetchImpl(url){if(String(url).includes("/oauth2/token"))return {ok:true,json:async()=>({access_token:"fixture-token"})}; if(String(url).endsWith("/capture")){captures++; if(scenario==="unknown")throw new Error("Capture response lost"); if(scenario==="revoked")db.prepare("UPDATE platform_pay_providers SET enabled=0 WHERE provider=?").run("paypal"); return {ok:true,json:async()=>({id:scenario==="order"?"ORDER-WRONG":"ORDER-123456",status:"COMPLETED",purchase_units:[{custom_id:scenario==="metadata"?"wrong-invoice":inv.id,reference_id:scenario==="reference"?"wrong-reference":inv.number,payments:{captures:[{id:"CAPTURE-123456",status:"COMPLETED",amount:{currency_code:scenario==="currency"?"USD":"AUD",value:scenario==="amount"?"53.91":"53.90"}}]}}]})};} return {ok:true,json:async()=>({id:"ORDER-123456",links:[{rel:"approve",href:"https://paypal.example.test/approve"}]})};}};
      const pay=createPlatformPay(options);
      db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,?)").run("paypal",JSON.stringify({v:{client_id:"fixture-client",client_secret:"fixture-secret"}}),new Date().toISOString());
      const handlers=new Map(); pay.install({get(url,...fns){handlers.set(url,fns.at(-1));},post(){},put(){}},{});
      const token=pay.payUrl(inv).split("/").at(-1);
      assert.equal((await pay.start(inv,token,"paypal")).ok,true);
      if(scenario==="unbound")db.prepare("DELETE FROM platform_pay_attempt_bindings").run();
      const invoke=async(activeHandlers=handlers)=>{let destination; await activeHandlers.get("/api/pay/:token/paypal-return")({params:{token},query:{token:"ORDER-123456"}},{redirect(code,url){assert.equal(code,303);destination=url;}});return destination;};
      const independentHandlers=new Map();
      if(scenario==="concurrent"){second=new Database(databasePath);createPlatformPay({...options,db:second}).install({get(url,...fns){independentHandlers.set(url,fns.at(-1));},post(){},put(){}},{});}
      const results=scenario==="concurrent"?await Promise.all([invoke(),invoke(independentHandlers),invoke()]):[await invoke()]; const result=results.find(r=>r.endsWith("?paid=1"))||results[0];
      assert.ok(result.endsWith(["valid","concurrent"].includes(scenario)?"?paid=1":"?pending=1"));
      assert.equal(settlements,["valid","concurrent","postcommit"].includes(scenario)?1:0);
      assert.equal(db.prepare("SELECT status FROM platform_invoices WHERE id=?").get(inv.id).status,["valid","concurrent","postcommit"].includes(scenario)?"paid":"sent");
      assert.equal(captures,scenario==="unbound"?0:1);
      const custodyRoutes=new Map();
      const guard=()=>{};
      pay.installReviews({get(url,...fns){custodyRoutes.set(url,fns.at(-1));},post(){},put(){}},{identity:guard,permit:()=>guard});
      let custody;
      custodyRoutes.get("/api/operator/platform/payment-custody")({}, {set(){return this;},json(value){custody=value;return this;}});
      assert.equal(custody.ok,true);
      assert.equal(custody.attempts.length,1);
      const item=custody.attempts[0];
      const expectedState=["valid","concurrent"].includes(scenario)?"recorded_settlement":scenario==="unbound"?"missing_evidence":["revoked","precommit","postcommit"].includes(scenario)?"capture_reconciliation_required":"capture_outcome_unconfirmed";
      assert.equal(item.state,expectedState);
      if(scenario==="revoked")assert.equal(item.credential_state,"credential_conflict");
      assert.equal(item.config_enc,undefined);
      assert.equal(item.credential_version,undefined);
      const reservations=db.prepare("SELECT * FROM platform_paypal_capture_reservations").all();
      const evidence=db.prepare("SELECT * FROM platform_paypal_capture_evidence").all();
      if(reservations.length){
        assert.throws(()=>db.prepare("UPDATE platform_paypal_capture_reservations SET created_at=?").run("changed"),/immutable/);
        assert.throws(()=>db.exec("DELETE FROM platform_paypal_capture_reservations"),/immutable/);
        assert.throws(()=>db.exec("INSERT OR REPLACE INTO platform_paypal_capture_reservations SELECT * FROM platform_paypal_capture_reservations"),/immutable/);
      }
      const captureAttention=pay.attentionItems().filter(item=>item.kind==="platform_paypal_capture_reconciliation");
      const unresolved=reservations.length>0 && !["valid","concurrent"].includes(scenario);
      assert.equal(captureAttention.length,unresolved?1:0);
      if(unresolved){
        assert.equal(captureAttention[0].invoice_id,inv.id);
        assert.equal(captureAttention[0].org,inv.organisation_id);
        assert.equal(captureAttention[0].level,"action");
        assert.ok(captureAttention[0].text.includes(evidence.length?"verified capture requires reconciliation":"capture outcome remains unconfirmed"));
      }

      assert.equal(reservations.length,scenario==="unbound"?0:1);
      assert.equal(evidence.length,["valid","concurrent","revoked","precommit","postcommit"].includes(scenario)?1:0);
      if(evidence.length){
        const e=evidence[0];
        assert.equal(e.attempt_id,reservations[0].attempt_id);
        assert.equal(e.capture_id,"CAPTURE-123456");
        assert.equal(e.order_id,"ORDER-123456");
        assert.equal(e.invoice_id,inv.id);
        assert.equal(e.organisation_id,inv.organisation_id);
        assert.equal(e.amount_cents,5390);
        assert.equal(e.currency,"AUD");
        assert.throws(()=>db.prepare("UPDATE platform_paypal_capture_evidence SET amount_cents=?").run(1),/immutable/);
        assert.throws(()=>db.exec("DELETE FROM platform_paypal_capture_evidence"),/immutable/);
        assert.throws(()=>db.exec("INSERT OR REPLACE INTO platform_paypal_capture_evidence SELECT * FROM platform_paypal_capture_evidence"),/immutable/);
        assert.throws(()=>db.prepare("INSERT INTO platform_paypal_capture_evidence VALUES (?,?,?,?,?,?,?,?)").run("another-attempt",e.capture_id,"another-order","another-invoice","another-org",5390,"AUD",e.observed_at),/immutable|UNIQUE/);
      }

      if(["precommit","postcommit"].includes(scenario)){db.close();db=new Database(databasePath);const reopenedHandlers=new Map();createPlatformPay({...options,db}).install({get(url,...fns){reopenedHandlers.set(url,fns.at(-1));},post(){},put(){}},{});assert.ok((await invoke(reopenedHandlers)).endsWith("?paid=1"));assert.equal(captures,1);assert.equal(settlements,1);assert.equal(settlementCalls,scenario==="precommit"?2:1);assert.equal(db.prepare("SELECT status FROM platform_pay_attempts WHERE provider=?").get("paypal").status,"paid");}
      if(["metadata","reference","unknown"].includes(scenario)){assert.ok((await invoke()).endsWith("?pending=1"));assert.equal(captures,1);assert.equal(settlements,0);}
      if(scenario==="valid"){assert.ok((await invoke()).endsWith("?paid=1"));assert.equal(captures,1);assert.equal(settlements,1);}
      if(scenario==="concurrent"){assert.equal(settlements,1);assert.equal(captures,1);assert.ok((await invoke()).endsWith("?paid=1"));assert.equal(captures,1);}
    } finally {if(second?.open)second.close();if(db.open)db.close();rmSync(directory,{recursive:true,force:true});}
  });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { createPlatformPay } from '../src/platform-pay.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('BE-02 SEC-02 successor binds Stripe and Square discrepancies and preserves settlement', async () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE platform_invoices (id TEXT PRIMARY KEY, organisation_id TEXT, number TEXT, total_cents INTEGER, status TEXT, payment_ref TEXT);
      CREATE TABLE users(id TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT);
      CREATE TABLE organisations(id TEXT PRIMARY KEY); INSERT INTO organisations VALUES ('org');`);
    let external;
    let settlements = 0;
    const base = 'https://billing.example.test';
    const stripeConfig = {secret_key: 'sk_test_fixture', webhook_secret: 'fixture-stripe-signing'};
    const squareConfig = {access_token: 'fixture', location_id: 'LOCATION', signature_key: 'fixture-square-signing'};
    const pay = createPlatformPay({ db, env: {PUBLIC_BASE_URL: base}, runtime: {decryptBundle: JSON.parse},
      async settle(id, {reference}) {
        settlements += db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=? AND status='sent'").run(reference,id).changes;
      },
      async fetchImpl(url) {
        assert.match(url, /^https:\/\/(api\.stripe\.com|connect\.squareupsandbox\.com)\//);
        return {ok: true, json: async () => ({id: external, url: base, payment_link: {url: base, order_id: external}})};
      }
    });
    const config = db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,'now')");
    config.run('stripe', JSON.stringify({v: stripeConfig}));
    config.run('square', JSON.stringify({v: squareConfig}));
    const handlers = new Map();
    pay.install({ get() {}, put() {}, post(url,...fns) { handlers.set(url, fns.at(-1)); } }, {});
    const webhook = async (provider, inv, ext, id, amount, overrides = {}, signing = true) => {
      const stripe = provider === 'stripe';
      const url = '/api/webhooks/payments/platform-' + provider;
      const body = stripe
        ? {livemode: false, type: 'checkout.session.completed', data: {object: {
          id: ext, payment_intent: id, client_reference_id: inv, currency: 'aud', amount_total: amount, payment_status: 'paid'
        }}, ...overrides}
        : {data: {object: {payment: {id, order_id: ext, status: 'COMPLETED', location_id: 'LOCATION', amount_money: {currency: 'AUD', amount}, ...overrides}}}};
      const rawBody = JSON.stringify(body);
      const ts = Math.floor(Date.now()/1000);
      const sig = stripe ? 't=' + ts + ',v1=' + createHmac('sha256', stripeConfig.webhook_secret).update(ts + '.' + rawBody).digest('hex')
        : createHmac('sha256', squareConfig.signature_key).update(base + url + rawBody).digest('base64');
      const res = {code: 200, status(code) { this.code = code; return this; }, json() {}};
      await handlers.get(url)({body, rawBody, get: () => signing ? sig : 'bad'},res);
      return res.code;
    };
    const cases = () => db.prepare('SELECT * FROM platform_payment_review_cases ORDER BY provider').all();
    for (const provider of ['stripe', 'square']) {
      const inv = {id: provider, organisation_id: 'org', number: provider, total_cents: 1000};
      db.prepare("INSERT INTO platform_invoices (id,organisation_id,number,total_cents,status,payment_ref) VALUES (?,?,?,?,'sent',NULL)").run(inv.id,inv.organisation_id,inv.number,1000);
      for (const suffix of ['first','extra','rotated','foreign']) {
        external = provider + '-' + suffix;
        assert.equal((await pay.start(inv, 'synthetic', provider)).ok,true);
      }
      const before = cases().length;
      await webhook(provider, inv.id, provider+'-first', provider+'-id1', 999);
      assert.equal(db.prepare('SELECT status FROM platform_invoices WHERE id=?').get(inv.id).status,'sent');
      await webhook(provider, inv.id, provider+'-first', provider+'-id1', 1000);
      const settled = db.prepare('SELECT * FROM platform_invoices WHERE id=?').get(inv.id);
      assert.equal(settled.status,'paid');
      const send = (amount, extra, signing) => webhook(provider,inv.id,provider+'-extra',provider+'-id2',amount,extra,signing);
      for (const invalid of [0, -1, 999.5, '999']) await send(invalid);
      assert.equal(await send(999, {}, false),400);
      if (provider === 'stripe') {
        await send(999, {account: 'acct_foreign'});
        await webhook(provider, 'foreign', provider+'-extra',provider+'-id2',999);
      } else {
        await send(999,{location_id:'OTHER'});
        await send(999,{amount_money:{currency:'USD',amount:999}});
      }
      const updateBinding = db.prepare(`UPDATE platform_pay_attempt_bindings SET organisation_id='other'
        WHERE attempt_id=(SELECT id FROM platform_pay_attempts WHERE external_id=?)`);
      updateBinding.run(provider+'-foreign');
      await webhook(provider,inv.id,provider+'-foreign',provider+'-id3',999);
      const change = db.prepare('UPDATE platform_pay_providers SET config_enc=? WHERE provider=?');
      const original = provider === 'stripe' ? stripeConfig : squareConfig;
      change.run(JSON.stringify({v:{...original, rotated:true}}),provider);
      await webhook(provider,inv.id,provider+'-rotated',provider+'-id4',999);
      change.run(JSON.stringify({v:original}),provider);
      assert.equal(cases().length,before);
      await Promise.all([send(999),send(999)]);
      await send(999);
      assert.equal(cases().length,before+1);
      const review = cases().find(item => item.provider === provider);
      assert.deepEqual([review.expected_cents,review.received_cents,review.currency],[1000,999,'AUD']);
      assert.equal(review.original_payment_ref,settled.payment_ref);
      assert.deepEqual(db.prepare('SELECT * FROM platform_invoices WHERE id=?').get(inv.id),settled);
    }
    assert.equal(settlements,2);
  } finally { db.close(); }
});

test('operator review decisions are scoped, immutable and replay-safe', async (t) => {
  const s = await startServer();
  t.after(() => s.stop());
  const owner = await seedOwner(s);
  const db = new Database(s.dbPath);
  t.after(() => db.close());
  const now = new Date().toISOString();
  const token = (id, grants) => {
    db.prepare("INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at) VALUES (?,?,?,'x','x','x','billing',?,'active',?)")
      .run(id,id+'@example.test',id,JSON.stringify(grants),now);
    db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)').run(createHash('sha256').update(id).digest('hex'), id, new Date(Date.now()+60000).toISOString(),now);
    return {'x-platform-session':id};
  };
  const reader = token('review-reader',['billing.read']);
  const writer = token('review-writer',['billing.read','billing.edit']);
  db.prepare('INSERT INTO platform_payment_review_cases VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('case','attempt','invoice',owner.org,'INV','bank-ref','stripe','checkout','payment',1000,999,'AUD','amount mismatch',now);
  const url = '/api/operator/platform/payment-reviews';
  const detail = url + '/case';
  const decide = (headers, body) => s.call('POST',detail+'/decisions',{headers,body});
  const cmd = {revision:0,key:randomUUID(),decision:'acknowledged',note:'Synthetic receipt checked'};
  assert.ok([401,403].includes((await s.call('GET',url,{cookie:owner.cookie})).status));
  assert.equal((await decide(reader,cmd)).status,403);
  assert.equal((await s.call('GET',url,{headers:reader})).json.can_edit,false);
  const before = Object.fromEntries(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND (name LIKE '%refund%' OR name LIKE '%credit%' OR name='platform_invoices')").all()
    .map(({name})=>[name,db.prepare(`SELECT * FROM "${name}"`).all()]));
  const alternative = {...cmd,key:randomUUID(),note:'Stale command'};
  const [first,second] = await Promise.all([decide(writer,cmd),decide(writer,alternative)]);
  assert.deepEqual([first.status,second.status].sort(),[200,409]);
  const [accepted, receipt] = first.status === 200 ? [cmd,first] : [alternative,second];
  assert.deepEqual((await decide(writer,accepted)).json,receipt.json);
  assert.equal((await decide(writer,{...accepted,note:'Conflicting replay'})).status,409);
  for (const [revision,decision] of [[1,'investigating'],[2,'uncertain'],[3,'investigating'],[4,'resolved_no_action']]) {
    assert.equal((await decide(writer,{revision,decision,key:randomUUID(),note:'Synthetic reconciliation note'})).status,200);
  }
  const result = (await s.call('GET',detail,{headers:reader})).json;
  assert.equal(result.history.length,5);
  assert.equal(result.history.at(-1).actor_id,'review-writer');
  assert.equal((await s.call('GET',url,{headers:reader})).json.cases[0].state,'resolved_no_action');
  for (const [table,rows] of Object.entries(before)) assert.deepEqual(db.prepare(`SELECT * FROM "${table}"`).all(),rows);
  assert.throws(()=>db.prepare("UPDATE platform_payment_review_events SET note='changed'").run(),/immutable/);
  assert.throws(()=>db.prepare('DELETE FROM platform_payment_review_cases').run(),/immutable/);
  assert.throws(()=>db.prepare('INSERT OR REPLACE INTO platform_payment_review_events SELECT * FROM platform_payment_review_events WHERE revision=1').run(),/immutable/);
});

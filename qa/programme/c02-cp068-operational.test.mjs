import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { ACTIONS } from '../../src/automation/catalogue.js';
import { installC02Schema } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const OPS = '/api/saas/pipeline/commercial-operations';

test('Issued quotes enter C02 through both acceptance routes and confirmation creates a billable product anchor', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'c67-char@c67.example.test' });
  const db = new Database(s.dbPath); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
  t.after(() => db.close());
  const call = (m, u, body, headers = {}) => s.call(m, u, { cookie: o.cookie, body, headers });
  const cmd = (body, key = randomUUID()) => call('POST', OPS, body, { 'Idempotency-Key': key });
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn='51824753556' WHERE id=?").run(o.org);
  await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts\nservices: Installation', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token })).json;
  const act = plan.configuration.activities.find(activity => activity.label === 'Retail parts');
  const service = plan.configuration.activities.find(activity => activity.label === 'Installation');
  const customer = (await call('POST', '/api/saas/customers', { name: 'Synthetic Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'each', cost: 2 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 10, unit_cost: 2 });
  installC02Schema(db);
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  const newQuote = async (title) => {
    const q = await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: customer, lines: [{ description: 'Brass valve', quantity: 1, unit_price: 20, tax_code: 'GST' }] });
    assert.equal(q.status, 201, JSON.stringify(q.json));
    return q.json.document.id;
  };


  const expiredQuote = await call('POST','/api/saas/finance/documents',{
    kind:'quote',title:'Expired quotation',customer_id:customer,valid_until:'2000-01-01',
    lines:[{description:'Item',quantity:1,unit_price:10,tax_code:'GST'}],
  });
  const expiredPath='/api/saas/finance/documents/'+expiredQuote.json.document.id;
  assert.equal((await call('POST',expiredPath+'/approve',{revision:1})).status,200);
  const expiry=await call('POST',expiredPath+'/issue',{});
  assert.equal(expiry.status,409);
  assert.match(expiry.text,/expired/);
  assert.equal(db.prepare('SELECT issued_at FROM tenant_documents WHERE id=?').pluck().get(expiredQuote.json.document.id),null);

  for (const source of ['business-hub', 'customer-link']) {
    const quoteId = await newQuote(`Issued quote via ${source}`);
    const base = `/api/saas/finance/documents/${quoteId}`;
    assert.equal((await call('POST', base + '/approve', { revision: 1 })).status, 200);
    const issued = await call('POST', base + '/issue', {});
    assert.equal(issued.status, 200, JSON.stringify(issued.json));
    assert.ok(issued.json.document.issued_at);
    if (source === 'business-hub') {
      const accept = `/api/saas/business-hub/quote/${quoteId}/accept`;
      assert.equal((await call('POST', accept, { revision: 2, evidence: 'Customer accepted by phone today' })).status, 409);
      assert.equal((await call('POST', accept, { revision: 1, evidence: 'Customer accepted by phone today' })).status, 200);
    } else {
      const link = await call('POST', `/api/saas/pipeline/quotes/${quoteId}/send`, { revision: 1, channels: [], local_only: true });
      assert.equal(link.status, 200, JSON.stringify(link.json));
      assert.deepEqual(link.json.queued, []);
      const response = await fetch(s.base + new URL(link.json.url).pathname, {
        method: 'POST', body: new URLSearchParams({ action: 'accept', name: 'Synthetic Customer', agree: '1' }),
      });
      assert.equal(response.status, 200, await response.text());
    }
    assert.deepEqual(db.prepare('SELECT status,issued_at,revision FROM tenant_documents WHERE id=?').get(quoteId), {
      status: 'accepted', issued_at: issued.json.document.issued_at, revision: 1,
    });
    const draft = await cmd({ action: 'draft', quoteId, quoteRevision: 1 });
    assert.equal(draft.status, 201, JSON.stringify(draft.json));
    const lineId = issued.json.document.lines[0].id;
    const confirm = { action: 'confirm', orderId: draft.json.order_id, expectedRevision: draft.json.revision,
      quoteRevision: 1, bindings: [{ lineId, itemId: item, kind: 'product',
        attribution: { revision: plan.revision, activityId: act.key, packId: act.pack_key } }] };
    const key = randomUUID();
    if (source === 'business-hub') {
      db.exec(`CREATE TRIGGER cp068_abort_anchor BEFORE INSERT ON work_orders WHEN NEW.product_order_id IS NOT NULL
        BEGIN SELECT RAISE(ABORT,'injected anchor failure'); END`);
      try {
        assert.equal((await cmd(confirm, key)).status, 500);
        const order = (await call('GET', `/api/saas/pipeline/commercial-orders/${draft.json.order_id}`)).json;
        assert.equal(order.order.state, 'draft');
        assert.equal(order.order.revision, draft.json.revision);
        assert.equal(order.order.billing_job_id, null);
        assert.deepEqual(order.lines, []);
      } finally {
        db.exec('DROP TRIGGER cp068_abort_anchor');
      }
    }
    const confirmed = await cmd(confirm, key);
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.json));
    assert.deepEqual((await cmd(confirm, key)).json, confirmed.json);
    const job = db.prepare('SELECT id,start_at,completed_at FROM work_orders WHERE product_order_id=?').all(draft.json.order_id);
    assert.deepEqual(job, [{ id: confirmed.json.work_order_id, start_at: null, completed_at: null }]);
    const history=await call('GET','/api/saas/customers/'+customer);
    assert.equal(history.status,200,history.text);
    const product=history.json.jobs.find(record=>record.id===confirmed.json.work_order_id);
    assert.equal(product.kind,'product_order');
    assert.ok(!Object.hasOwn(product,'before_count') && !Object.hasOwn(product,'after_count'));
    const search = await call('GET', '/api/saas/search?q=' + encodeURIComponent(`Issued quote via ${source}`));
    assert.equal(search.status,200);
    assert.equal(search.json.results.some(result => result.type === 'job' && result.id === confirmed.json.work_order_id),false);
    assert.equal(search.json.results.some(result => result.type === 'product_order' && result.id === quoteId),true);
    const action = ACTIONS.change_job_price;
    const context = { db, org:o.org, actor:o.uid, params:{work_order_id:confirmed.json.work_order_id,new_price:25}, deps:{} };
    assert.equal(action.analyse(context),null, 'manual analysis must omit a consolidated billing anchor');
    assert.throws(() => action.execute(context,{work_order_id:confirmed.json.work_order_id,old_price_cents:0,new_price_cents:2500}),
      /requires consolidated billing/, 'a queued draft cannot change a protected balance');
    assert.equal(db.prepare('SELECT price_cents FROM work_orders WHERE organisation_id=? AND id=?').pluck().get(o.org,confirmed.json.work_order_id),0);
    const delivery = await cmd({ action: 'fulfil_product', lineId, expectedRevision: confirmed.json.revision, quantity: '1' });
    assert.equal(delivery.status, 200, JSON.stringify(delivery.json));
    assert.equal(typeof delivery.json.revision, 'number');
    assert.equal((await cmd({ action: 'fulfil_product', lineId, expectedRevision: confirmed.json.revision, quantity: '1' })).json.code, 'C02_ORDER_CHANGED');
    const invoice = await call('POST', `/api/saas/finance/jobs/${confirmed.json.work_order_id}/draft-invoice`,
      { revision: delivery.json.revision }, { 'Idempotency-Key': randomUUID() });
    assert.equal(invoice.status, 201, JSON.stringify(invoice.json));
  }
  const hybrid = await call('POST','/api/saas/finance/documents',{kind:'quote',title:'Supply and install',customer_id:customer,lines:[
    {description:'Parts',quantity:2,unit_price:10,tax_code:'GST'},
    {description:'Installation',quantity:1,unit_price:50,tax_code:'GST'},
  ]});
  assert.equal(hybrid.status,201,JSON.stringify(hybrid.json));
  const quote = hybrid.json.document, hp = `/api/saas/finance/documents/${quote.id}`;
  assert.equal((await call('POST',hp+'/approve',{revision:quote.revision})).status,200);
  assert.equal((await call('POST',hp+'/issue',{})).status,200);
  assert.equal((await call('POST',`/api/saas/business-hub/quote/${quote.id}/accept`,{revision:quote.revision,evidence:'Accepted after reviewing the issued quote.'})).status,200);
  const hd=await cmd({action:'draft',quoteId:quote.id,quoteRevision:quote.revision});
  assert.equal(hd.status,201,JSON.stringify(hd.json));
  const attribution = activity => ({revision:plan.revision,activityId:activity.key,packId:activity.pack_key});
  const hc=await cmd({action:'confirm',orderId:hd.json.order_id,quoteRevision:quote.revision,expectedRevision:hd.json.revision,bindings:[
    {lineId:quote.lines[0].id,kind:'product',itemId:item,attribution:attribution(act)},
    {lineId:quote.lines[1].id,kind:'service',attribution:attribution(service)},
  ]});
  assert.equal(hc.status,200,JSON.stringify(hc.json));
  const product={action:'fulfil_product',lineId:quote.lines[0].id,quantity:'1'};
  assert.equal((await cmd({...product,expectedRevision:hc.json.revision})).json.code,'C02_BILLING_ANCHOR_REVIEW');
  const booking=await call('POST',`/api/saas/pipeline/quotes/${quote.id}/book`,{
    start_at:new Date(Date.now()+48*60*60*1000).toISOString(),revision:quote.revision,
  });
  assert.equal(booking.status,201,JSON.stringify(booking.json));
  const binding=await cmd({action:'bind_service',orderId:hd.json.order_id,bookingId:booking.json.id,expectedRevision:hc.json.revision});
  assert.equal(binding.status,200,JSON.stringify(binding.json));
  const delivered=await cmd({...product,expectedRevision:binding.json.revision});
  assert.equal(delivered.status,200,JSON.stringify(delivered.json));
  assert.equal(delivered.json.state,'partially_fulfilled');
  assert.equal((await call('POST',`/api/saas/pipeline/jobs/${booking.json.work_order_id}/complete`,{})).status,200);
  const done=await cmd({action:'fulfil_service',lineId:quote.lines[1].id,expectedRevision:delivered.json.revision});
  assert.equal(done.status,200,JSON.stringify(done.json));
  const cancelled=await cmd({action:'cancel_remainder',orderId:hd.json.order_id,expectedRevision:done.json.revision});
  assert.equal(cancelled.status,200,JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.state,'partially_fulfilled_remainder_cancelled');
  const hybridInvoice=await call('POST',`/api/saas/finance/jobs/${booking.json.work_order_id}/draft-invoice`,{revision:cancelled.json.revision},{'Idempotency-Key':randomUUID()});
  assert.equal(hybridInvoice.status,201,JSON.stringify(hybridInvoice.json));
  const lines=db.prepare('SELECT description,quantity FROM fin_lines WHERE organisation_id=? AND document_id=? ORDER BY position').all(o.org,hybridInvoice.json.invoice_id);
  assert.deepEqual(lines,[{description:'Parts',quantity:1},{description:'Installation',quantity:1}]);

  const remedies='/api/saas/stock/remedy-cases';
  const privateText={defect:'Synthetic defect',requestedOutcome:'Case outcome',privateNotes:'Initial private notes'};
  const created=await call('POST',remedies,{action:'create',orderId:hd.json.order_id,lineId:null,safetyConcern:false,...privateText},{'Idempotency-Key':randomUUID()});
  assert.equal(created.status,201,JSON.stringify(created.json));
  const caseId=created.json.case_id, read=()=>call('GET',remedies+'/'+caseId);
  const command=(body,key=randomUUID())=>call('POST',remedies,{caseId,...body},{'Idempotency-Key':key});
  assert.equal((await read()).json.history[0].recorded_by,o.uid);
  assert.equal((await command({action:'review',expectedRevision:1,...privateText})).status,200);
  assert.equal((await read()).json.history.length,1);
  const revision={action:'review',expectedRevision:2,...privateText,privateNotes:'Later private notes'};
  const key=randomUUID();
  const [first,second]=await Promise.all([command(revision,key),command(revision,key)]);
  assert.deepEqual([first.status,second.status],[200,200]);
  assert.deepEqual(second.json,first.json);
  assert.deepEqual((await command(revision,key)).json,first.json);
  assert.equal((await command({...revision,privateNotes:'Other text'},key)).status,409);
  assert.equal((await command(revision)).status,409);
  const historyResponse=await read();
  assert.equal((await fetch(s.base+remedies+'/'+caseId,{headers:{cookie:o.cookie}})).headers.get('cache-control'),'no-store');
  const history=historyResponse.json.history;
  assert.deepEqual(history.map(row=>row.revision),[1,3]);
  assert.equal(history[0].private_notes,privateText.privateNotes);
  assert.equal((await command({action:'escalate',expectedRevision:3})).status,200);
  assert.equal((await command({action:'resolve',expectedRevision:4})).status,200);
  assert.deepEqual((await read()).json.history,history);
  for (const sql of [
    "UPDATE c02_remedy_revisions SET private_notes='changed'",
    "DELETE FROM c02_remedy_revisions",
    "INSERT OR REPLACE INTO c02_remedy_revisions SELECT * FROM c02_remedy_revisions WHERE revision=3",
    "INSERT INTO c02_remedy_revisions SELECT * FROM c02_remedy_revisions WHERE revision=3 ON CONFLICT DO UPDATE SET private_notes='changed'",
  ]) assert.throws(()=>db.exec(sql),/immutable|conflicts/);
  const exported=await call('GET','/api/saas/data-export?table=c02_remedy_cases');
  assert.ok(!JSON.stringify(exported.json).includes('private notes'));
  const historyExport=await call('GET','/api/saas/data-export?table=c02_remedy_revisions');
  assert.ok(!JSON.stringify(historyExport.json).includes('private notes'));
  const foreignOwner=await seedOwner(s,{email:'foreign-remedy@example.test'});
  const target=remedies+'/'+caseId;
  assert.equal((await s.call('GET',target,{cookie:foreignOwner.cookie})).status,404);
  assert.equal((await s.call('GET',target)).status,401);
  const audit=db.prepare("SELECT result_json FROM c02_commands WHERE kind='remedy'").all();
  assert.ok(!JSON.stringify(audit).includes('private notes'));

  const report = await call('GET', '/api/saas/finance/reports/gst?from=2000-01-01&to=2100-01-01');
  assert.equal(report.json.report.costing_status, 'purchase_tax_unresolved');
  assert.equal(report.json.report.net_gst_cents, null);
  const earlier = await call('GET', '/api/saas/finance/reports/gst?from=2000-01-01&to=2000-12-31');
  assert.equal(earlier.json.report.costing_status, undefined);
  const other = await seedOwner(s, {email:'cp068-other@example.test'});
  const foreign = await s.call('GET','/api/saas/finance/reports/gst?from=2000-01-01&to=2100-01-01',{cookie:other.cookie});
  assert.equal(foreign.json.report.costing_status,undefined);
  const csv=await call('GET','/api/saas/finance/reports/gst.csv?from=2000-01-01&to=2100-01-01');
  assert.match(csv.text,/Purchase evidence,,purchase_tax_unresolved/);
  const role=db.prepare("UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?");
  role.run('admin',o.org,o.uid);
  assert.equal((await read()).status,403);
  assert.equal((await command(revision,key)).status,403);
  role.run('owner',o.org,o.uid);
  db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=?").run(o.uid);
  assert.equal((await read()).status,401);
  assert.equal((await command(revision,key)).status,401);
});

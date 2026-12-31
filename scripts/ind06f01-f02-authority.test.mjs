import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';
import { installC02Schema } from '../src/c02-schema.js';
import { installStockSites } from '../src/stock-sites.js';
import { createOperationalAuthority, resolveOperationalBookingSite } from '../src/ind06-operational-authority.js';
import { createStaffAccess } from '../src/staff-access.js';

test('actual application grants exact scoped reads and permanently invalidates obsolete authority', async t => {
  const server = await startServer({ JOBS_DISABLED: '1', MARKETING_SEND_WINDOW: 'off', PLATFORM_RECEIPT_CAPTURE: '1' });
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const foreign = await seedOwner(server, { email: 'foreign@example.test' });
  const { org } = owner;
  const db = new Database(server.dbPath);
  const writer = new Database(server.dbPath);
  db.pragma('recursive_triggers = ON');
  t.after(() => { db.close(); writer.close(); });
  const now = new Date().toISOString();
  function actor(role) {
    const uid = randomUUID(), token = randomBytes(24).toString('hex'), session = randomUUID();
    db.prepare(`INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?)`).run(uid, uid + '@example.test', role, 'fixture', 'fixture', now, now);
    db.prepare('INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org,uid,role,now);
    db.prepare('INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)')
      .run(session, uid, createHash('sha256').update(token).digest('hex'), expires(1), now, now);
    return { uid, session, token, cookie: 'fp_session=' + token, slug: owner.slug };
  }
  function expires(days) { return new Date(Date.now() + days * 86400000).toISOString(); }
  const manager = actor('manager'), worker = actor('worker'), unassigned = actor('worker');
  const settings = { packs: [{ key: 'pack' }], activities: [{ key: 'repairs', pack_key: 'pack', label: 'Repairs',
    operating_context: { review: 'owner_reviewed', declaration: { role: 'primary', model: 'services', payer: 'customer',
      scope: 'ordinary', locations: [
        { code: 'Workshop', mode: 'premises', state: 'reported', country: 'AU', region: 'WA' },
        { code: 'Vehicle', mode: 'mobile', state: 'reported', country: 'AU', region: 'WA' },
      ] } } }] };
  const site = { revision: 1, activityId: 'repairs', packId: 'pack', locationOrdinal: 0 };
  function publish(revision) {
    db.prepare(`INSERT INTO workspace_configuration_revisions(organisation_id,revision,schema_version,configuration_json,
      metadata_json,context_hash,approved_by,approved_at) VALUES (?,?,1,?,?,?,?,?)`)
      .run(org,revision,JSON.stringify(settings),JSON.stringify({ composition: { models: [{ activity_key: 'repairs', model: 'services' }] } }),
        'context-' + revision,owner.uid,now);
  }
  publish(1);
  function booking(label, selection) {
    const id = randomUUID(), job = randomUUID();
    const scope = selection ? db.transaction(() => resolveOperationalBookingSite(db,org,selection))() : null;
    db.prepare('INSERT INTO work_orders(id,organisation_id,title,start_at,created_at,updated_at) VALUES (?,?,?,?,?,?)')
      .run(job,org,label,now,now,now);
    db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,title,status,created_by,created_at,updated_at,
      start_at,work_order_id,operating_site_json,amount_cents) VALUES (?,?,'booking',?,'booked',?,?,?,?,?,?,9999)`)
      .run(id,org,label,owner.uid,now,now,now,job,scope && JSON.stringify(scope));
    return { id, job };
  }
  const target = booking('Scoped repair',site);
  const sibling = booking('Unapproved sibling', { ...site, locationOrdinal: 1 });
  const historical = booking('Historical booking', null);
  const workforceId = randomUUID();
  db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,status,created_at,updated_at) VALUES (?,?,?,?,'active',?,?)")
    .run(workforceId,org,worker.uid,'Assigned worker',now,now);
  const offer = randomUUID();
  db.prepare("INSERT INTO job_offers(id,organisation_id,work_order_id,worker_id,status,offered_at) VALUES (?,?,?,?,'accepted',?)")
    .run(offer,org,target.job,workforceId,now);
  installC02Schema(db);
  installStockSites(db);
  function stock(siteId) {
    const item = randomUUID();
    db.prepare("INSERT INTO stock_items(id,organisation_id,name,sku,unit,created_at,updated_at) VALUES (?,?,?,'same sku','each',?,?)")
      .run(item,org,'Scoped stock',now,now);
    if (siteId) {
      db.prepare("INSERT INTO ind03_sites VALUES (?,?,?,'warehouse',?,?)").run(org,siteId,'Stock site',owner.uid,now);
      db.prepare("INSERT INTO c02_stock_profiles VALUES (?,?,'each',1000000,?,?)").run(org,item,owner.uid,now);
      db.prepare("INSERT INTO ind03_pools VALUES (?,?,?,'same sku',?,?)").run(org,item,siteId,owner.uid,now);
    }
    return item;
  }
  const item = stock('warehouse'), sameSku = stock('other-warehouse'), unbound = stock(null), legacy = stock(null);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,?,'each',1000000,?,?)").run(org,unbound,owner.uid,now);
  const call = (who, path, body, headers) => server.call(body === undefined ? 'GET' : 'POST', '/api/saas' + path,
    { cookie: who?.cookie, body, headers });
  const auth = (who, path, body) => call(who, '/operational-authority' + path, body);
  const grant = (who, recipient, scope, expiresAt = expires(1), key = randomUUID()) =>
    call(who,'/operational-authority/grants',{ userId: recipient.uid, scope, expiresAt },{ 'Idempotency-Key': key });
  const siteGrant = { operation: 'booking.read', site };
  const poolGrant = { operation: 'stock_pool.read', itemId: item, siteId: 'warehouse' };
  const detail = (who, id = target.id) => auth(who,'/bookings/' + id);
  const revoke = (who, id) => auth(who,'/grants/' + id + '/revoke',{});
  assert.equal((await detail(null)).status,401);
  assert.equal((await detail(manager)).status,404);
  assert.equal((await call(owner,'/pipeline/booking')).json.records.length,3);
  assert.deepEqual((await call(manager,'/pipeline/booking')).json.records,[]);
  assert.deepEqual((await call(worker,'/business-hub/booking')).json.records,[]);
  assert.doesNotMatch((await call(manager,'/business-archive')).text,/Historical booking|Scoped repair/);
  assert.equal((await grant(manager,worker,siteGrant)).status,403);
  assert.equal((await grant(foreign,manager,siteGrant)).status,422);
  assert.equal((await grant(owner,unassigned,siteGrant)).status,422);
  assert.equal((await grant(owner,worker,poolGrant)).status,422);
  assert.equal((await grant(owner,manager,siteGrant,expires(31))).status,422);
  assert.equal((await grant(owner,manager,siteGrant,expires(-1))).status,422);
  assert.equal((await grant(owner,manager,{ ...poolGrant, itemId: unbound })).status,422);
  assert.equal((await grant(owner,manager,{ ...poolGrant, siteId: 'other-warehouse' })).status,422);
  assert.equal((await grant(owner,manager,{ ...siteGrant, site: { ...site, locationOrdinal: 7 } })).status,422);

  // AUD-17C.2: CRM and commercial authority boundaries.
  const crmCustomer = randomUUID();
  const crmQuote = randomUUID();
  const crmInvoice = randomUUID();

  db.prepare(`INSERT INTO tenant_customers
    (id,organisation_id,name,status,created_at,updated_at)
    VALUES (?,?,?,'lead',?,?)`)
    .run(crmCustomer,org,'CRM authority fixture',now,now);

  db.prepare(`UPDATE work_orders SET customer_id=?
    WHERE id=? AND organisation_id=?`)
    .run(crmCustomer,target.job,org);

  db.prepare(`INSERT INTO tenant_documents
    (id,organisation_id,kind,title,status,created_by,
     created_at,updated_at,customer_id,work_order_id,amount_cents)
    VALUES (?,?,'quote',?,'draft',?,?,?,?,?,45000)`)
    .run(crmQuote,org,'CRM quote fixture',owner.uid,
      now,now,crmCustomer,target.job);

  db.prepare(`INSERT INTO tenant_documents
    (id,organisation_id,kind,title,status,created_by,
     created_at,updated_at,customer_id,work_order_id,
     source_id,amount_cents)
    VALUES (?,?,'invoice',?,'draft',?,?,?,?,?,?,98765)`)
    .run(crmInvoice,org,'Restricted invoice fixture',
      owner.uid,now,now,crmCustomer,target.job,crmQuote);

  const crmData = r => r.json?.data ?? r.json;

  const ownerDirectory = await call(owner,'/customers');
  assert.equal(ownerDirectory.status,200);

  const ownerCustomer = crmData(ownerDirectory).customers
    .find(c=>c.id===crmCustomer);

  assert.equal(ownerCustomer.job_count,1);
  assert.equal(ownerCustomer.status,'current');

  const managerDirectory = await call(manager,'/customers');
  assert.equal(managerDirectory.status,200);

  const managerCustomer = crmData(managerDirectory).customers
    .find(c=>c.id===crmCustomer);

  assert.equal(managerCustomer.job_count,null);
  assert.equal(managerCustomer.last_job_at,null);
  assert.equal(managerCustomer.status,'lead');

  assert.equal(
    crmData(managerDirectory).availability.job_metadata,false);

  const managerProfile = await call(
    manager,'/customers/'+crmCustomer);

  assert.equal(managerProfile.status,200);
  assert.deepEqual(crmData(managerProfile).jobs,[]);
  assert.equal(
    crmData(managerProfile).availability.full_job_history,false);
  assert.equal(
    crmData(managerProfile).availability.job_media,false);

  const managerQuotes = await call(manager,'/pipeline/quote');
  assert.equal(managerQuotes.status,200);

  const restrictedQuote = managerQuotes.json.records
    .find(r=>r.id===crmQuote);

  assert.ok(restrictedQuote);
  assert.equal(restrictedQuote.job,null);
  assert.equal(restrictedQuote.work_order_id,null);
  assert.equal(restrictedQuote.operating_site,null);
  assert.equal(restrictedQuote.total_cents,45000);

  assert.equal(
    (await call(manager,'/pipeline/invoice')).status,403);

  const managerTrail = await call(
    manager,'/pipeline/trail/'+crmQuote);

  assert.equal(managerTrail.status,200);
  assert.ok(managerTrail.json.chain.some(r=>r.id===crmQuote));
  assert.ok(!managerTrail.json.chain.some(r=>r.id===crmInvoice));
  assert.deepEqual(managerTrail.json.payments,[]);
  assert.deepEqual(managerTrail.json.events,[]);
  assert.equal(managerTrail.json.availability.payments,false);

  const managerOverview = await call(manager,'/pipeline/overview');
  assert.equal(managerOverview.status,200);

  for(const key of [
    'bookings','allocated','to_invoice','unpaid','paid'
  ]){
    const stage=managerOverview.json.stages.find(s=>s.key===key);
    assert.ok(stage,key);
    assert.equal(stage.available,false,key);
    assert.equal(stage.count,null,key);
    assert.equal(stage.total_cents,null,key);
    assert.deepEqual(stage.items,[],key);
  }

  const refusedLink = await server.call(
    'PUT','/api/saas/work-orders/'+target.job+'/customer',
    {cookie:manager.cookie,body:{customer_id:null}});

  assert.equal(refusedLink.status,403);

  assert.equal(db.prepare(
    'SELECT customer_id FROM work_orders WHERE id=?'
  ).get(target.job).customer_id,crmCustomer);

  assert.equal(
    (await call(foreign,'/customers/'+crmCustomer)).status,404);

  console.log('PASS: AUD-17C.2 CRM authority boundaries');
  console.log('PASS: Restricted directory metadata');
  console.log('PASS: Ungranted customer job history');
  console.log('PASS: Pipeline finance isolation');
  console.log('PASS: Restricted operational stages');
  console.log('PASS: Unauthorised customer-link mutation refused');
  console.log('PASS: Cross-tenant customer refusal');

  // AUD-17C.2: independent delegated financial authority.
  const financeActor = actor('manager');

  const policyContext = {
    saas:{
      organisation_id:org,
      user_id:financeActor.uid,
      session_id:financeActor.session,
      role:'manager'
    }
  };

  const financeAccess = createStaffAccess({db});

  const financeMembership = db.prepare(
    "SELECT created_at FROM memberships WHERE organisation_id=? AND user_id=? AND status='active'"
  ).get(org,financeActor.uid);

  assert.ok(financeMembership);

  db.prepare(`INSERT INTO staff_access_policies
    (organisation_id,user_id,membership_created_at,
     mode,grants_json,revision,updated_by,updated_at)
    VALUES (?,?,?,'custom',?,1,?,?)`)
    .run(org,financeActor.uid,financeMembership.created_at,
      JSON.stringify(['finance.read']),owner.uid,now);

  assert.equal(financeAccess.can(
    policyContext,'finance','read'),true);

  assert.equal(financeAccess.can(
    policyContext,'jobs','read'),false);

  assert.equal(financeAccess.can(
    policyContext,'finance','edit'),false);

  const delegatedInvoices = await call(
    financeActor,'/pipeline/invoice');

  assert.equal(delegatedInvoices.status,200);

  const delegatedInvoice = delegatedInvoices.json.records
    .find(r=>r.id===crmInvoice);

  assert.ok(delegatedInvoice);
  assert.equal(delegatedInvoice.total_cents,98765);
  assert.equal(delegatedInvoice.work_order_id,target.job);
  assert.equal(delegatedInvoice.job.id,target.job);

  assert.deepEqual(
    Object.keys(delegatedInvoice.job).sort(),
    [
      'id','price_cents','paid_cents','owing_cents',
      'invoice_issued_at','due_at'
    ].sort()
  );

  assert.equal(delegatedInvoice.operating_site,null);
  assert.equal(delegatedInvoice.review,null);
  assert.equal(delegatedInvoice.operational_history_available,false);

  assert.equal(
    (await call(financeActor,'/pipeline/booking')).status,403);

  assert.equal(
    (await call(financeActor,
      '/pipeline/invoices/'+crmInvoice+'/issue',{})).status,403);

  assert.equal(
    (await call(manager,
      '/documents/'+crmInvoice+'/attachments')).status,403);

  assert.equal(
    (await call(financeActor,
      '/documents/'+crmInvoice+'/attachments')).status,200);

  assert.equal(
    (await call(foreign,
      '/documents/'+crmInvoice+'/attachments')).status,404);

  console.log('PASS: Independent finance read authority');
  console.log('PASS: Minimal invoice financial projection');
  console.log('PASS: Finance read cannot issue invoices');
  console.log('PASS: Finance access does not grant booking access');
  console.log('PASS: Independent attachment permissions');

  const managerExpiry = expires(30), managerKey = randomUUID();
  const managerGrant = await grant(owner,manager,siteGrant,managerExpiry,managerKey);
  assert.equal(managerGrant.status,201,managerGrant.text);
  const replay = await grant(owner,manager,siteGrant,managerExpiry,managerKey);
  assert.equal(replay.status,200,replay.text);
  assert.deepEqual(replay.json,managerGrant.json);

  const grantedProfile = await call(
    manager,'/customers/'+crmCustomer);

  assert.equal(grantedProfile.status,200);

  const grantedJobs = crmData(grantedProfile).jobs;

  assert.deepEqual(
    grantedJobs.map(j=>j.id),[target.job]);

  assert.equal(grantedJobs[0].scoped_read,true);

  assert.equal(
    crmData(grantedProfile).availability.full_job_history,false);

  assert.equal(
    crmData(grantedProfile).availability.job_media,false);

  for(const key of [
    'address','price_cents','paid_cents',
    'photo_count','media_count','offers'
  ]){
    assert.equal(Object.hasOwn(grantedJobs[0],key),false,key);
  }

  console.log('PASS: Customer profile exposes only granted booking');

  assert.equal((await grant(owner,manager,siteGrant)).status,422);
  assert.equal((await grant(owner,worker,siteGrant)).status,201);
  const inventoryGrant = await grant(owner,manager,poolGrant);
  assert.equal(inventoryGrant.status,201,inventoryGrant.text);
  assert.equal((await detail(worker)).status,200);
  for (const who of [owner,manager,worker]) {
    const forbidden = await server.call('GET','/api/operator/billing/receipt-scopes',{ cookie:who.cookie });
    assert.equal(forbidden.status,401,forbidden.text);
    assert.doesNotMatch(forbidden.text,/organisations|receipt_intents/);
  }

  db.prepare("UPDATE work_orders SET status='allocated' WHERE id=?").run(target.job);
  assert.equal((await detail(worker,sibling.id)).status,404);
  assert.equal((await detail(manager,historical.id)).status,404);
  assert.equal((await detail(foreign)).status,404);
  assert.equal((await call(manager,'/operational-authority/bookings/' + target.id,undefined,
    { 'X-Organisation-Id': foreign.org })).status,403);
  assert.equal((await call(manager,'/pipeline/trail/' + target.id)).status,404);
  const list = await call(manager,'/pipeline/booking');
  assert.deepEqual(list.json.records.map(row => row.id),[target.id]);
  assert.doesNotMatch(list.text,/amount_cents|customer|acceptance_evidence|paid_cents/);
  assert.deepEqual((await call(manager,'/business-hub/booking')).json,list.json);
  assert.deepEqual((await call(worker,'/business-hub/booking')).json,list.json);
  const from = new Date(Date.parse(now) - 86400000).toISOString(), to = new Date(Date.parse(now) + 86400000).toISOString();
  const calendar = '/calendar?' + new URLSearchParams({ from, to });
  assert.equal((await call(owner,calendar)).json.events.filter(row => row.type === 'booking').length,3);
  const calendarEvents = (await call(manager,calendar)).json.events.filter(row => row.type === 'booking');
  assert.deepEqual(calendarEvents.map(row => row.title),['Scoped repair']);
  assert.equal(Object.hasOwn(calendarEvents[0],'location'),false);
  const clash = await call(manager,'/appointments',{ title: 'Conflicting test appointment', starts_at: now });
  assert.equal(clash.status,409,clash.text);
  assert.doesNotMatch(clash.text,/Unapproved sibling|Historical booking/);
  assert.ok(clash.json.conflicts.some(row => row.type === 'busy' && !Object.hasOwn(row,'start')));
  assert.equal((await call(manager,'/pipeline/bookings/' + target.id + '/reschedule',
    { revision: 1, start_at: '2099-01-01T00:00:00Z' }, { 'Idempotency-Key': randomUUID() })).status,403);
  const physical = await auth(manager,'/stock-pools/' + item);
  assert.equal(physical.status,200,physical.text);
  assert.equal(physical.json.item.available_atoms,'0');
  assert.doesNotMatch(physical.text,/cost|supplier|value_cents/);
  assert.equal((await auth(manager,'/stock-pools/' + sameSku)).status,404);
  assert.deepEqual((await auth(manager,'/stock-pools')).json.items,[physical.json.item]);
  assert.equal((await auth(worker,'/stock-pools')).status,403);
  assert.equal((await call(owner,'/stock')).json.items.some(row => row.id === unbound),true);
  assert.deepEqual((await call(manager,'/stock')).json.items.map(row => row.id),[legacy]);

  // AUD-17C.4: inventory privacy and exact stock-pool boundaries.
  db.prepare('UPDATE stock_items SET cost_cents=? WHERE organisation_id=? AND id=?')
    .run(123456,org,legacy);

  const ownerInventory=await call(owner,'/stock');
  assert.equal(ownerInventory.status,200);
  assert.equal(ownerInventory.json.items.find(i=>i.id===legacy).cost_cents,123456);

  const managerInventory=await call(manager,'/stock');
  assert.equal(managerInventory.status,200);

  for(const collection of ['items','most_used','reorder']){
    for(const row of managerInventory.json[collection]){
      assert.equal(Object.hasOwn(row,'cost_cents'),false);
      assert.equal(Object.hasOwn(row,'value_cents'),false);
    }
  }

  assert.equal(managerInventory.json.summary.value_cents,null);
  assert.equal(managerInventory.json.summary.valuation_status,'restricted');

  assert.equal((await call(manager,'/stock/items/'+item+'/moves')).status,404);
  assert.equal((await call(manager,'/stock/items/'+sameSku+'/moves')).status,404);

  const scopedInventory=await auth(manager,'/stock-pools');
  assert.equal(scopedInventory.status,200);

  assert.deepEqual(scopedInventory.json.items.map(i=>i.id),[item]);

  assert.deepEqual(
    Object.keys(scopedInventory.json.items[0]).sort(),
    ['id','site_id','site_label','name','unit',
      'available_atoms','reconciliation_required'].sort()
  );

  assert.equal((await auth(worker,'/stock-pools')).status,403);


  // Independent financial mutation authority.
  const costBefore=db.prepare(`
    SELECT cost_cents FROM stock_items
    WHERE organisation_id=? AND id=?
  `).get(org,legacy).cost_cents;

  const moveCountBefore=db.prepare(`
    SELECT COUNT(*) n FROM stock_moves
    WHERE organisation_id=? AND item_id=?
  `).get(org,legacy).n;

  const forbiddenCostCreation=await call(manager,'/stock/items',{
    name:'Unauthorised financial stock fixture',
    unit:'each',
    cost:999
  });

  assert.equal(forbiddenCostCreation.status,403);

  assert.equal(db.prepare(`
    SELECT COUNT(*) n FROM stock_items
    WHERE organisation_id=? AND name=?
  `).get(org,'Unauthorised financial stock fixture').n,0);

  for(const cost of [999,costBefore/100]){
    const response=await server.call(
      'PATCH','/api/saas/stock/items/'+legacy,{
        cookie:manager.cookie,
        body:{cost}
      }
    );
    assert.equal(response.status,403);
  }

  const forbiddenCostMovement=await call(manager,
    '/stock/items/'+legacy+'/move',
    {kind:'in',qty:1,unit_cost:999},
    {'Idempotency-Key':randomUUID()}
  );

  assert.equal(forbiddenCostMovement.status,403);

  assert.equal(db.prepare(`
    SELECT cost_cents FROM stock_items
    WHERE organisation_id=? AND id=?
  `).get(org,legacy).cost_cents,costBefore);

  assert.equal(db.prepare(`
    SELECT COUNT(*) n FROM stock_moves
    WHERE organisation_id=? AND item_id=?
  `).get(org,legacy).n,moveCountBefore);

  const enrolledMoveCountBefore=db.prepare(`
    SELECT COUNT(*) n FROM stock_moves
    WHERE organisation_id=? AND item_id=?
  `).get(org,unbound).n;

  const forbiddenEnrolledMovement=await call(manager,
    '/stock/items/'+unbound+'/move',
    {kind:'in',qty:1},
    {'Idempotency-Key':randomUUID()}
  );

  assert.equal(forbiddenEnrolledMovement.status,404);

  assert.equal(db.prepare(`
    SELECT COUNT(*) n FROM stock_moves
    WHERE organisation_id=? AND item_id=?
  `).get(org,unbound).n,enrolledMoveCountBefore);

  const replayKey=randomUUID();
  const replayBody={kind:'in',qty:1};
  const replayPath='/stock/items/'+legacy+'/move';

  const initialMovement=await call(manager,replayPath,
    replayBody,{'Idempotency-Key':replayKey});

  assert.equal(initialMovement.status,201);

  const acceptedReplay=await call(manager,replayPath,
    replayBody,{'Idempotency-Key':replayKey});

  assert.equal(acceptedReplay.status,201);

  assert.equal(db.prepare(`
    SELECT COUNT(*) n FROM stock_moves
    WHERE organisation_id=? AND item_id=?
  `).get(org,legacy).n,moveCountBefore+1);

  const stockManagerMembership=db.prepare(`
    SELECT created_at FROM memberships
    WHERE organisation_id=? AND user_id=? AND status='active'
  `).get(org,manager.uid);

  assert.ok(stockManagerMembership);

  db.prepare(`
    INSERT INTO staff_access_policies
    (organisation_id,user_id,membership_created_at,
     mode,grants_json,revision,updated_by,updated_at)
    VALUES (?,?,?,'custom',?,1,?,?)
  `).run(org,manager.uid,stockManagerMembership.created_at,
    JSON.stringify(['stock.read']),owner.uid,now);

  try{
    const deniedReplay=await call(manager,replayPath,
      replayBody,{'Idempotency-Key':replayKey});

    assert.equal(deniedReplay.status,403);

    const deniedNew=await call(manager,replayPath,
      replayBody,{'Idempotency-Key':randomUUID()});

    assert.equal(deniedNew.status,403);

    assert.equal(db.prepare(`
      SELECT COUNT(*) n FROM stock_moves
      WHERE organisation_id=? AND item_id=?
    `).get(org,legacy).n,moveCountBefore+1);
  }finally{
    db.prepare(`
      DELETE FROM staff_access_policies
      WHERE organisation_id=? AND user_id=?
    `).run(org,manager.uid);
  }

  console.log('# PASS: Financial creation and cost-edit refusal');
  console.log('# PASS: Financial movement refusal without mutation');
  console.log('# PASS: Enrolled stock mutation refusal');
  console.log('# PASS: Actual endpoint replay executes exactly once');
  console.log('# PASS: Revoked edit authority refuses replay and new commands');

  console.log('# PASS: Inventory financial redaction');
  console.log('# PASS: Exact stock-pool projection');
  console.log('# PASS: Restricted movement history');
  console.log('# PASS: Worker stock-pool refusal');

  assert.deepEqual((await call(worker,'/stock/choices')).json.items.map(row => row.id),[legacy]);
  assert.equal((await call(manager,'/stock/items/' + unbound + '/moves')).status,404);
  assert.equal((await auth(worker,'/stock-pools/' + item)).status,404);
  assert.equal((await call(manager,'/pipeline/invoice')).status,403);
  assert.equal((await call(manager,'/stock/locations',{ action: 'approve_site', type: 'warehouse', label: 'Unauthorised' })).status,403);
  assert.equal((await revoke(foreign,managerGrant.json.id)).status,404);
  assert.equal((await revoke(manager,managerGrant.json.id)).status,403);
  db.prepare("INSERT INTO staff_access_policies VALUES (?,?,?,'custom','[]',1,?,?)").run(org,manager.uid,now,owner.uid,now);
  assert.equal((await detail(manager)).status,403);
  assert.equal((await auth(manager,'/stock-pools/' + item)).status,403);
  db.prepare('UPDATE staff_access_policies SET grants_json=? WHERE organisation_id=? AND user_id=?')
    .run(JSON.stringify(['jobs.read']),org,manager.uid);
  assert.equal((await detail(manager)).status,200);
  assert.equal((await auth(manager,'/stock-pools/' + item)).status,403);
  db.prepare('DELETE FROM staff_access_policies WHERE organisation_id=? AND user_id=?').run(org,manager.uid);

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  t.after(() => browser.close());
  async function acceptFixtureTerms(page) {
    const dialog = page.locator('dialog.legal-modal');
    await dialog.getByRole('checkbox').check();
    await dialog.getByRole('button', { name: 'I agree and continue' }).click();
    await dialog.waitFor({ state: 'hidden' });
  }
  for (const [who, width, label, path, status] of [
    [owner,1280,'owner','/pipeline/booking',200],
    [manager,1280,'manager','/operational-authority/bookings/' + target.id,200],
    [worker,390,'worker','/operational-authority/bookings/' + target.id,200],
    [unassigned,390,'unassigned','/operational-authority/bookings/' + target.id,404],
  ]) {
    const ctx = await ownerContext(browser,server,who,{ viewport: { width, height: 850 } });
    const page = await ctx.newPage();
    const response = await page.goto(server.base + '/api/saas' + path);
    assert.equal(response.status(),status);
    if (process.env.OPRUN_IND06_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.OPRUN_IND06_SCREENSHOTS,process.version + '-' + label + '.png') });
    }
    if (label === 'owner' || label === 'manager') {
      await page.goto(server.base + '/saas/workspace.html#work/bookings');
      if (label === 'manager') await acceptFixtureTerms(page);
      const card = page.locator('#bookings-view').getByRole('heading', { name: 'Scoped repair', exact: true });
      await card.waitFor({ timeout: 14000 });
      await card.scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#bookings-view').getByRole('heading', { name: 'Historical booking', exact: true }).count(),
        label === 'owner' ? 1 : 0);
      if (label === 'manager') {
        assert.equal(await page.getByText('Unapproved sibling', { exact: true }).count(),0);
        assert.equal(await page.getByText('Historical booking', { exact: true }).count(),0);
        const bookingCard = card.locator('xpath=ancestor::article');
        assert.equal(await bookingCard.getByRole('button', { name: /History|Reschedule|Offer/ }).count(),0);
        assert.doesNotMatch(await bookingCard.innerText(),/null|nullnull|No customer linked/);
      }
      if (process.env.OPRUN_IND06_SCREENSHOTS) {
        await page.screenshot({ path: join(process.env.OPRUN_IND06_SCREENSHOTS,process.version + '-' + label + '-workspace.png') });
      }
    }
    if (label === 'worker') {
      await page.goto(server.base + '/saas/workspace.html#customers/jobs');
      await acceptFixtureTerms(page);
      const job = page.locator('#jobs-view').getByText('Scoped repair', { exact: true }).first();
      await job.waitFor({ timeout: 14000 });
      await job.scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#jobs-view').getByText('Unapproved sibling', { exact: true }).count(),0);
      if (process.env.OPRUN_IND06_SCREENSHOTS) {
        await page.screenshot({ path: join(process.env.OPRUN_IND06_SCREENSHOTS,process.version + '-worker-workspace.png') });
      }
    }
    await ctx.close();
  }

  // AUD-17C.4: actual delegated inventory presentation.
  const grantedPool=(await auth(manager,'/stock-pools')).json.items
    .find(row=>row.id===item);

  assert.ok(grantedPool);

  const inventoryContext=await ownerContext(browser,server,manager,{
    viewport:{width:390,height:844}
  });

  try{
    const page=await inventoryContext.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));

    await page.goto(server.base+'/saas/workspace.html#customers/stock');

    const legalDialog=page.locator('dialog.legal-modal');

    if(await legalDialog.isVisible())
      await acceptFixtureTerms(page);

    const scopedCard=page.locator('#stock-list .stock-product-card')
      .filter({hasText:'Assigned stock pool'})
      .filter({hasText:grantedPool.site_label});

    await scopedCard.waitFor({timeout:15000});

    assert.equal(await scopedCard.count(),1);

    assert.equal(await scopedCard.getByRole('button').count(),0);

    assert.doesNotMatch(await scopedCard.innerText(),
      /Unit cost|Stock value|Movement history|1234\.56/);

    await page.locator('#stock-filter').selectOption('available');

    if(!grantedPool.reconciliation_required &&
       grantedPool.available_atoms!=='0'){
      await scopedCard.waitFor({timeout:5000});
    }

    await page.locator('#stock-filter').selectOption('all');

    if(process.env.OPRUN_EVIDENCE){
      await page.screenshot({
        path:process.env.OPRUN_EVIDENCE+'/manager-stock-granted.png'
      });
    }

    assert.equal((await revoke(owner,inventoryGrant.json.id)).status,200);
    assert.equal((await auth(manager,'/stock-pools/' + item)).status,404);

    // Confirm revocation is reflected without reloading the page.
    await scopedCard.waitFor({state:'detached',timeout:40000});

    assert.equal(await page.locator('#stock-list .stock-product-card')
      .filter({hasText:'Assigned stock pool'}).count(),0);

    if(process.env.OPRUN_EVIDENCE){
      await page.screenshot({
        path:process.env.OPRUN_EVIDENCE+'/manager-stock-revoked.png'
      });
    }

    assert.deepEqual(errors,[]);

    console.log('# PASS: Manager exact stock-pool browser projection');
    console.log('# PASS: No delegated stock-pool mutation controls');
    console.log('# PASS: Revoked stock pool removed by permission refresh');

  }finally{
    await inventoryContext.close();
  }

  assert.equal((await grant(owner,manager,poolGrant)).status,201);

  // Use the assigned worker so the established manager grant remains available
  // for the independent-connection revocation interleaving below.
  const suspension = writer.transaction(() => {
    writer.prepare("UPDATE users SET status='suspended' WHERE id=?").run(worker.uid);
    assert.ok(writer.prepare(`SELECT 1 FROM ind06_authority_grants g JOIN ind06_authority_revocations r
      ON r.grant_id=g.id WHERE g.org=? AND g.user_id=? AND r.reason='membership_changed'`).get(org, worker.uid));
  });
  suspension.immediate();
  assert.equal((await detail(worker)).status,401);
  writer.prepare("UPDATE users SET status='active' WHERE id=?").run(worker.uid);
  assert.equal((await detail(worker)).status,404);
  assert.deepEqual((await call(worker,'/business-hub/booking')).json.records,[]);
  assert.equal((await call(worker,calendar)).status,403);
  assert.equal((await grant(owner,worker,siteGrant)).status,201);
  assert.equal((await detail(worker)).status,200);

  // Commit revocation on a second connection after the reader pins its snapshot.
  const real = createStaffAccess({ db });
  let interleave = true;
  const context = { saas: { organisation_id: org, user_id: manager.uid, session_id: manager.session, role: 'manager' } };
  const authority = createOperationalAuthority({ db, can(...args) {
    if (interleave) {
      interleave = false;
      writer.prepare("INSERT INTO ind06_authority_revocations VALUES (?,?,?,'owner')")
        .run(managerGrant.json.id,owner.uid,Date.now());
    }
    return real.can(...args);
  } });
  assert.equal(authority.bookings(context,target.id)?.id,target.id);
  assert.equal((await detail(manager)).status,404);

  const revokedProfile = await call(
    manager,'/customers/'+crmCustomer);

  assert.equal(revokedProfile.status,200);
  assert.deepEqual(crmData(revokedProfile).jobs,[]);
  assert.equal(
    crmData(revokedProfile).availability.job_media,false);

  console.log('PASS: Revoked booking disappears from customer profile');

  assert.equal((await revoke(owner,managerGrant.json.id)).status,404);
  assert.equal((await grant(owner,manager,siteGrant,managerExpiry,managerKey)).status,409);
  assert.equal((await grant(owner,manager,siteGrant)).status,201);
  db.prepare("UPDATE memberships SET role='employee' WHERE organisation_id=? AND user_id=?").run(org,manager.uid);
  assert.equal((await detail(manager)).status,404);
  db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(org,manager.uid);
  assert.equal((await detail(manager)).status,404);
  assert.equal((await auth(manager,'/stock-pools/' + item)).status,404);
  const regrant = await grant(owner,manager,siteGrant);
  assert.equal(regrant.status,201,regrant.text);
  db.prepare("DELETE FROM memberships WHERE organisation_id=? AND user_id=?").run(org,manager.uid);
  assert.equal((await detail(manager)).status,401);
  db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES (?,?,'manager',?)").run(org,manager.uid,now);
  assert.equal((await detail(manager)).status,404);
  assert.equal((await grant(owner,manager,siteGrant)).status,201);
  db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(org,manager.uid);
  db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(org,manager.uid);
  assert.equal((await detail(manager)).status,404);
  assert.equal((await grant(owner,manager,siteGrant)).status,201);
  assert.equal((await grant(owner,manager,poolGrant)).status,201);
  assert.equal((await auth(manager,'/stock-pools/' + item)).status,200);
  writer.prepare("UPDATE users SET status='suspended' WHERE id=?").run(manager.uid);
  writer.prepare("UPDATE users SET status='active' WHERE id=?").run(manager.uid);
  assert.equal((await auth(manager,'/stock-pools/' + item)).status,404);
  assert.equal((await detail(manager)).status,404);
  assert.equal((await grant(owner,manager,siteGrant)).status,201);
  const future = createOperationalAuthority({ db, can: real.can, clock: () => Date.now() + 2 * 86400000 });
  db.prepare('UPDATE user_sessions SET expires_at=? WHERE id=?').run(expires(5),manager.session);
  assert.equal(future.bookings(context,target.id),null);
  db.prepare('DELETE FROM user_sessions WHERE id=?').run(manager.session);
  assert.equal((await detail(manager)).status,401);
  db.prepare("UPDATE job_offers SET status='declined' WHERE id=?").run(offer);
  assert.equal((await detail(worker)).status,404);
  db.prepare("UPDATE job_offers SET status='accepted' WHERE id=?").run(offer);
  assert.equal((await detail(worker)).status,200);
  db.prepare("UPDATE tenant_documents SET operating_site_json='null' WHERE id=?").run(target.id);
  assert.equal((await detail(worker)).status,404);
  const snapshot = db.transaction(() => resolveOperationalBookingSite(db,org,site))();
  db.prepare('UPDATE tenant_documents SET operating_site_json=? WHERE id=?').run(JSON.stringify(snapshot),target.id);
  publish(2);
  assert.equal((await detail(worker)).status,404);
  assert.equal((await grant(owner,unassigned,siteGrant)).status,422);
  assert.equal((await grant(owner,manager,{ ...siteGrant, site: { ...site, revision: 2 } })).status,201);
  settings.activities.push(structuredClone(settings.activities[0]));
  publish(3);
  assert.equal((await grant(owner,manager,{ ...siteGrant, site: { ...site, revision: 3 } })).status,422);
  settings.activities.pop();
  settings.activities[0].operating_context.declaration.scope = 'regulated';
  publish(4);
  assert.equal((await grant(owner,manager,{ ...siteGrant, site: { ...site, revision: 4 } })).status,422);
  assert.throws(() => db.prepare('DELETE FROM ind06_authority_grants WHERE id=?').run(managerGrant.json.id), /immutable/);
  assert.throws(() => db.prepare('UPDATE ind06_authority_revocations SET recorded_at=0 WHERE grant_id=?').run(managerGrant.json.id), /immutable/);
  assert.equal((await auth(owner,'/grants')).json.grants.length >= 5,true);
  assert.equal((await auth(worker,'/grants')).status,403);
});

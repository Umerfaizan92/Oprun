import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import express from 'express';
import {installPipeline} from '../src/pipeline.js';
import {startServer} from './test-server.mjs';
import {seedOwner} from './visual/session.mjs';

const fixtureConfiguration=()=>({packs:[{key:'pack'}],activities:[{key:'repair',pack_key:'pack',label:'Repairs',
    operating_context:{review:'owner_reviewed',declaration:{role:'primary',model:'services',payer:'customer',scope:'ordinary',locations:[
      {code:'Workshop',mode:'premises',state:'reported',country:'AU',region:'WA'},
      {code:'Mobile west',mode:'mobile',state:'reported',country:'AU',region:'WA'},
    ]}}}]});
const fixtureMetadata=JSON.stringify({composition:{models:[{activity_key:'repair',model:'services'}]}});

test('site-bound booking and durable rescheduling use the existing pipeline routes',async t=>{
  const db=new Database(':memory:');
  db.exec(`
    CREATE TABLE organisations(id TEXT PRIMARY KEY);
    CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT);
    CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT,status TEXT);
    CREATE TABLE tenant_customers(id TEXT,organisation_id TEXT,name TEXT,email TEXT,phone TEXT,address TEXT);
    CREATE TABLE tenant_documents(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,customer_id TEXT,title TEXT,
      body TEXT,amount_cents INTEGER,status TEXT,revision INTEGER DEFAULT 1,start_at TEXT,created_by TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE work_orders(id TEXT PRIMARY KEY,organisation_id TEXT,title TEXT,address TEXT,start_at TEXT,estimated_hours REAL,
      required_workers INTEGER,required_level INTEGER,required_skills TEXT,customer_id TEXT,price_cents INTEGER,gst_applies INTEGER,
      created_at TEXT,updated_at TEXT,status TEXT DEFAULT 'awaiting_allocation',completed_at TEXT,paid_cents INTEGER DEFAULT 0);
    CREATE TABLE job_offers(organisation_id TEXT,work_order_id TEXT,status TEXT);
    CREATE TABLE workspace_configuration_revisions(organisation_id TEXT,revision INTEGER,configuration_json TEXT,metadata_json TEXT,restored_from INTEGER);
    INSERT INTO organisations VALUES ('org'),('foreign');
    INSERT INTO users VALUES ('owner','active'),('manager','active'),('foreign','active');
    INSERT INTO memberships VALUES ('org','owner','owner','active'),('org','manager','manager','active'),('foreign','foreign','owner','active');
    INSERT INTO tenant_customers VALUES ('buyer','org','Fixture buyer',NULL,NULL,NULL);
    INSERT INTO tenant_documents(id,organisation_id,kind,title,amount_cents,status) VALUES
      ('quote','org','quote','Repair',1200,'accepted'),('legacy','org','quote','Legacy',1750,'accepted');
    UPDATE tenant_documents SET customer_id='buyer' WHERE id='quote';
  `);
  const configuration=fixtureConfiguration();
  const config=db.prepare("INSERT INTO workspace_configuration_revisions VALUES ('org',?,?,?,NULL)");
  config.run(1,JSON.stringify(configuration),fixtureMetadata);
  const app=express(), audit=[];
  app.use(express.json());
  installPipeline(app,{db,staffAccess:{can:()=>true},saasAudit:(_req,action)=>audit.push(action),
    requireSaasUser(req,res,next) {
      req.saas=db.prepare("SELECT * FROM memberships WHERE user_id=? AND status='active'").get(req.get('x-fixture-actor'));
      return req.saas ? next() : res.sendStatus(401);
    },
  });
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>{server.closeAllConnections();server.close();db.close();});
  const base='http://127.0.0.1:'+server.address().port+'/api/saas/pipeline';
  async function call(path,body,actor='owner',key=randomUUID()) {
    const response=await fetch(base+path,{method:body?'POST':'GET',headers:{...(actor ? {'x-fixture-actor':actor} : {}),
      'content-type':'application/json','Idempotency-Key':key},body:body&&JSON.stringify(body)});
    return {status:response.status,body:await response.text()};
  }
  assert.equal((await call('/booking-sites',undefined,null)).status,401);
  assert.equal((await call('/booking-sites',undefined,'manager')).status,403);
  const foreignSites=await call('/booking-sites',undefined,'foreign');
  assert.equal(foreignSites.status,200);
  assert.deepEqual(JSON.parse(foreignSites.body).sites,[]);
  const options=await call('/booking-sites');
  assert.equal(options.status,200);
  const {sites}=JSON.parse(options.body);
  assert.deepEqual(sites.map(site=>site.label),['Workshop','Mobile west']);
  const body={revision:1,start_at:'2090-08-01T23:30:00+08:00',estimated_hours:2,address:'Customer destination',operating_site:sites[1].selection};
  assert.equal((await call('/quotes/quote/book',{...body,operating_site:{...body.operating_site,revision:2}})).status,409);
  assert.equal((await call('/quotes/quote/book',body,'manager')).status,403);
  assert.equal((await call('/quotes/quote/book',body,'foreign')).status,404);
  db.exec(`CREATE TABLE c02_orders(organisation_id TEXT,id TEXT,quote_id TEXT,customer_id TEXT,confirmed_at TEXT,billing_job_id TEXT,billing_anchor_kind TEXT);
    CREATE TABLE c02_lines(organisation_id TEXT,order_id TEXT,kind TEXT,approved_revision INTEGER,activity_id TEXT,pack_id TEXT,location_ordinal INTEGER);
    INSERT INTO c02_orders VALUES ('org','order','quote','buyer','confirmed',NULL,NULL);
    INSERT INTO c02_lines VALUES ('org','order','service',1,'repair','pack',0);`);
  assert.equal((await call('/quotes/quote/book',body)).status,409);
  db.exec("UPDATE c02_lines SET location_ordinal=1");
  const bookingKey=randomUUID(), booking=await call('/quotes/quote/book',body,'owner',bookingKey);
  assert.equal(booking.status,201,booking.body);
  assert.deepEqual(await call('/quotes/quote/book',body,'owner',bookingKey),booking);
  const booked=JSON.parse(booking.body);
  const path='/bookings/'+booked.id+'/reschedule';
  const before=db.prepare('SELECT operating_site_json FROM tenant_documents WHERE id=?').pluck().get(booked.id);
  assert.equal(JSON.parse(before).location_label,'Mobile west');
  assert.equal(db.prepare('SELECT address FROM work_orders WHERE id=?').pluck().get(booked.work_order_id),'Customer destination');
  configuration.activities[0].operating_context.declaration.scope='regulated';
  config.run(2,JSON.stringify(configuration),fixtureMetadata);
  assert.deepEqual(JSON.parse((await call('/booking-sites')).body).sites,[]);
  const legacy=await call('/quotes/legacy/book',{revision:1,start_at:body.start_at});
  assert.equal(legacy.status,201,legacy.body);
  assert.equal(db.prepare('SELECT operating_site_json FROM tenant_documents WHERE id=?').pluck().get(JSON.parse(legacy.body).id),null);
  const move={revision:1,start_at:'2090-08-05T01:00:00+08:00'};
  assert.equal((await call(path,move,null)).status,401);
  assert.equal((await call(path,move,'foreign')).status,404);
  assert.equal((await call(path,move,'manager')).status,403);
  assert.equal((await call(path,{...move,start_at:'2090-08-05T01:00:00'})).status,400);
  const key=randomUUID();
  const [first,second]=await Promise.all([call(path,move,'owner',key),call(path,move,'owner',key)]);
  assert.equal(first.status,200,first.body);
  assert.deepEqual(first,second);
  assert.equal((await call(path,move)).status,409);
  assert.equal((await call(path,{...move,revision:2},'owner',key)).status,409);
  assert.equal(audit.filter(action=>action==='booking.rescheduled').length,1);
  db.prepare("INSERT INTO job_offers VALUES ('org',?,'offered')").run(booked.work_order_id);
  assert.equal((await call(path,{...move,revision:2})).status,409);
  db.exec("UPDATE memberships SET role='manager' WHERE user_id='owner'");
  assert.equal((await call(path,move,'owner',key)).status,403);
  assert.deepEqual(db.prepare('SELECT start_at,revision,amount_cents,operating_site_json FROM tenant_documents WHERE id=?').get(booked.id),
    {start_at:'2090-08-04T17:00:00.000Z',revision:2,amount_cents:1200,operating_site_json:before});
  assert.deepEqual(db.prepare('SELECT start_at,estimated_hours,price_cents FROM work_orders WHERE id=?').get(booked.work_order_id),
    {start_at:'2090-08-04T17:00:00.000Z',estimated_hours:2,price_cents:1200});
  db.prepare("UPDATE work_orders SET completed_at='2090-08-05' WHERE id=?").run(booked.work_order_id);
  const draft=await call('/jobs/'+booked.work_order_id+'/invoice',{},'manager');
  assert.equal(draft.status,409,draft.body);
  assert.match(draft.body,/requires consolidated billing/);
  assert.equal(db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind='invoice'").pluck().get(),0);

});

test('booking site discovery and rescheduling enforce real tenant sessions', async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server);
  const manager=await seedOwner(server,{email:'manager@example.test'});
  const foreign=await seedOwner(server,{email:'foreign@example.test'});
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  const now=new Date().toISOString();
  db.prepare("INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,'manager',?)")
    .run(owner.org,manager.uid,now);
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES (?,1,1,?,?,'synthetic',?,?)`)
    .run(owner.org,JSON.stringify(fixtureConfiguration()),fixtureMetadata,owner.uid,now);
  const quote=randomUUID();
  db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,title,status,amount_cents,revision,created_by,created_at,updated_at)
    VALUES (?,?,'quote','Synthetic authority check','accepted',1200,1,?,?,?)`).run(quote,owner.org,owner.uid,now,now);
  const call=(method,path,actor,body,key=randomUUID(),organisation=actor?.org)=>{
    return server.call(method,'/api/saas/pipeline'+path,{
      cookie:actor?.cookie,body,headers:{'Idempotency-Key':key,...(organisation?{'X-Organisation-Id':organisation}:{})},
    });
  };
  assert.equal((await call('GET','/booking-sites')).status,401);
  assert.equal((await call('GET','/booking-sites',manager,undefined,undefined,owner.org)).status,403);
  assert.equal((await call('GET','/booking-sites',foreign,undefined,undefined,owner.org)).status,403);
  const foreignSites=await call('GET','/booking-sites',foreign);
  assert.equal(foreignSites.status,200);
  assert.deepEqual(foreignSites.json.sites,[]);
  const sites=await call('GET','/booking-sites',owner);
  assert.equal(sites.status,200);
  assert.deepEqual(sites.json.sites.map(site=>site.label),['Workshop','Mobile west']);
  const book=await call('POST',`/quotes/${quote}/book`,owner,{
    revision:1,start_at:'2090-08-01T23:30:00+08:00',operating_site:sites.json.sites[0].selection,
  });
  assert.equal(book.status,201,book.text);
  const path=`/bookings/${book.json.id}/reschedule`;
  const move={revision:1,start_at:'2090-08-05T01:00:00+08:00'};
  assert.equal((await call('POST',path,undefined,move)).status,401);
  assert.equal((await call('POST',path,manager,move,undefined,owner.org)).status,403);
  assert.equal((await call('POST',path,foreign,move)).status,404);
  const command=randomUUID();
  const changed=await call('POST',path,owner,move,command);
  assert.equal(changed.status,200,changed.text);
  assert.equal(changed.json.start_at,'2090-08-04T17:00:00.000Z');
  db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.equal((await call('POST',path,owner,move,command)).status,403);
});

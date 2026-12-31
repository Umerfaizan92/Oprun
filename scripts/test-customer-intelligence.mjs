import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const s = await startServer({
  JOBS_DISABLED:'1',
  PLATFORM_RECEIPT_DISPATCH:'0'
});

let passed=0;

async function check(name,fn){
  await fn();
  passed++;
  console.log('PASS',name);
}

try {
  const a=await seedOwner(s,{
    business:'Synthetic CRM Alpha',
    email:'crm-alpha@example.test'
  });

  const b=await seedOwner(s,{
    business:'Synthetic CRM Beta',
    email:'crm-beta@example.test'
  });

  async function get(owner,query=''){
    const r=await s.call(
      'GET','/api/saas/customers'+query,
      {cookie:owner.cookie}
    );

    assert.equal(r.status,200,r.text);

    const d=r.json?.data??r.json;

    assert.ok(Array.isArray(d.customers));
    assert.ok(d.summary);
    assert.ok(d.directory);

    return d;
  }

  await check('Empty workspace reports genuine zero totals',async()=>{
    const d=await get(a);

    assert.deepEqual(d.summary,{
      total:0,current:0,future:0,past:0,other:0
    });

    assert.equal(d.directory.matched,0);
    assert.equal(d.directory.truncated,false);
  });

  const db=new Database(s.dbPath);
  const now=new Date().toISOString();

  const insert=db.prepare(`
    INSERT INTO tenant_customers
      (id,organisation_id,name,email,status,
       created_by_user_id,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)
  `);

  try {
    db.transaction(()=>{
      for(let i=0;i<1050;i++){
        const status=i<350?'current':
          i<700?'lead':'past';

        insert.run(
          randomUUID(),a.org,
          'Customer '+String(i).padStart(4,'0'),
          'customer'+i+'@example.test',
          status,a.uid,now,now
        );
      }

      insert.run(
        randomUUID(),a.org,
        'ZZZ Unique Customer',
        'unique@example.test',
        'current',a.uid,now,now
      );

      insert.run(
        randomUUID(),b.org,
        'Private Beta Customer',
        'private-beta@example.test',
        'past',b.uid,now,now
      );
    })();
  } finally {
    db.close();
  }

  await check('Full totals exceed directory response limit',async()=>{
    const d=await get(a);

    assert.deepEqual(d.summary,{
      total:1051,
      current:351,
      future:350,
      past:350,
      other:0
    });

    assert.equal(d.customers.length,1000);
    assert.equal(d.directory.matched,1051);
    assert.equal(d.directory.returned,1000);
    assert.equal(d.directory.limit,1000);
    assert.equal(d.directory.truncated,true);
  });

  await check('Search finds customer beyond original limit',async()=>{
    const d=await get(a,'?q=ZZZ%20Unique');

    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].name,'ZZZ Unique Customer');
    assert.equal(d.summary.total,1051);
    assert.equal(d.directory.matched,1);
    assert.equal(d.directory.truncated,false);
  });

  await check('Status filter operates before directory limit',async()=>{
    const d=await get(a,'?status=past');

    assert.equal(d.customers.length,350);
    assert.ok(d.customers.every(c=>c.status==='past'));
    assert.equal(d.directory.matched,350);
    assert.equal(d.summary.total,1051);
  });

  await check('Combined search and status filter',async()=>{
    const d=await get(a,'?status=current&q=unique');

    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].name,'ZZZ Unique Customer');

    const none=await get(a,'?status=past&q=unique');

    assert.equal(none.customers.length,0);
    assert.equal(none.summary.total,1051);
  });

  await check('Tenant isolation for directory and statistics',async()=>{
    const d=await get(b);

    assert.equal(d.summary.total,1);
    assert.equal(d.summary.past,1);
    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].name,'Private Beta Customer');

    const hidden=await get(a,'?q=private-beta');

    assert.equal(hidden.customers.length,0);
    assert.equal(hidden.summary.total,1051);
  });

  await check('Search input remains literal and parameterised',async()=>{
    const query=new URLSearchParams({
      q:"' OR 1=1 --"
    });

    const d=await get(a,'?'+query);

    assert.equal(d.customers.length,0);
    assert.equal(d.summary.total,1051);
  });

  await check('Unauthenticated customer access refused',async()=>{
    const r=await s.call(
      'GET','/api/saas/customers'
    );

    assert.ok([401,403].includes(r.status),r.text);
    assert.ok(!r.text.includes('Private Beta Customer'));
  });

  assert.equal(passed,8);

  console.log('CUSTOMER INTELLIGENCE SUMMARY',{
    passed,
    expected:8,
    syntheticCustomers:1052,
    isolatedTenants:2
  });

} finally {
  await s.stop();
}

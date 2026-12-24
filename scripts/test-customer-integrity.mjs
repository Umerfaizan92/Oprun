import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {startServer} from './test-server.mjs';
import {seedOwner} from './visual/session.mjs';

const s=await startServer({
  JOBS_DISABLED:'1',
  PLATFORM_RECEIPT_DISPATCH:'0'
});

const results=[];

async function check(name,fn){
  try{
    await fn();
    results.push({name,passed:true});
    console.log('PASS',name);
  }catch(e){
    results.push({
      name,passed:false,error:e.message
    });
    console.log('FAIL',name,e.message);
  }
}

try{
  const a=await seedOwner(s,{
    business:'Synthetic Integrity Alpha',
    email:'integrity-alpha@example.test'
  });

  const b=await seedOwner(s,{
    business:'Synthetic Integrity Beta',
    email:'integrity-beta@example.test'
  });

  const ids={
    unicode:randomUUID(),
    promoted:randomUUID(),
    foreign:randomUUID(),
    past:randomUUID(),
    private:randomUUID(),
    job:randomUUID()
  };

  const now=new Date().toISOString();
  const db=new Database(s.dbPath);

  try{
    const customer=db.prepare(`
      INSERT INTO tenant_customers
      (id,organisation_id,name,email,status,
       created_by_user_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)
    `);

    const job=db.prepare(`
      INSERT INTO work_orders
      (id,organisation_id,customer_id,title,
       start_at,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)
    `);

    const photo=db.prepare(`
      INSERT INTO job_photos
      (id,organisation_id,work_order_id,stage,
       kind,original_name,stored_name,mime_type,
       size_bytes,created_by_user_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)
    `);

    const reason=db.prepare(`
      INSERT INTO job_media_reasons
      (id,organisation_id,work_order_id,stage,
       reason_code,created_by_user_id,created_at)
      VALUES (?,?,?,?,?,?,?)
    `);

    db.transaction(()=>{
      customer.run(
        ids.unicode,a.org,'ÉLODIE MÜLLER',
        'unicode@example.test','current',
        a.uid,now,now
      );

      customer.run(
        ids.promoted,a.org,'Promoted Customer',
        'promoted@example.test','lead',
        a.uid,now,now
      );

      customer.run(
        ids.foreign,a.org,'Foreign Link Customer',
        'foreign@example.test','lead',
        a.uid,now,now
      );

      customer.run(
        ids.past,a.org,'Past Customer',
        'past@example.test','past',
        a.uid,now,now
      );

      customer.run(
        ids.private,b.org,'Private Beta Record',
        'private@example.test','current',
        b.uid,now,now
      );

      job.run(
        ids.job,a.org,ids.promoted,
        'Synthetic Alpha Job',
        now,'awaiting_allocation',now,now
      );

      job.run(
        randomUUID(),a.org,ids.past,
        'Synthetic Historical Job',
        now,'awaiting_allocation',now,now
      );

      // Deliberately inconsistent tenant reference.
      job.run(
        randomUUID(),b.org,ids.foreign,
        'Private Foreign Job',
        now,'awaiting_allocation',now,now
      );

      photo.run(
        randomUUID(),a.org,ids.job,'before',
        'photo','alpha.jpg','alpha.jpg',
        'image/jpeg',100,a.uid,now
      );

      for(const stage of ['before','after']){
        photo.run(
          randomUUID(),b.org,ids.job,stage,
          'photo','beta.jpg','beta.jpg',
          'image/jpeg',100,b.uid,now
        );

        reason.run(
          randomUUID(),b.org,ids.job,stage,
          'private_beta_reason',b.uid,now
        );
      }

      reason.run(
        randomUUID(),a.org,ids.job,'after',
        'synthetic_alpha_reason',a.uid,now
      );
    })();

  }finally{
    db.close();
  }

  async function get(owner,url){
    const r=await s.call(
      'GET',url,{cookie:owner.cookie}
    );

    assert.equal(r.status,200,r.text);
    return r.json?.data??r.json;
  }

  async function search(owner,q,status){
    const params=new URLSearchParams({q});

    if(status)params.set('status',status);

    return get(
      owner,'/api/saas/customers?'+params
    );
  }

  async function detail(owner,id){
    return get(
      owner,'/api/saas/customers/'+id
    );
  }

  await check('Unicode search through actual API',async()=>{
    for(const q of [
      'élodie','ÉLODIE','müller','MÜLLER',
      'E\u0301lodie'
    ]){
      const d=await search(a,q);
      assert.equal(d.customers.length,1,q);
      assert.equal(d.customers[0].id,ids.unicode);
    }
  });

  await check('Lead with own job becomes current',async()=>{
    const d=await search(a,'Promoted','current');

    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].status,'current');
    assert.equal(d.customers[0].job_count,1);

    const profile=await detail(a,ids.promoted);
    assert.equal(profile.customer.status,'current');
  });

  await check('Foreign job cannot promote customer',async()=>{
    const d=await search(a,'Foreign Link','lead');

    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].status,'lead');
    assert.equal(d.customers[0].job_count,0);
    assert.equal(d.customers[0].last_job_at,null);

    const profile=await detail(a,ids.foreign);
    assert.equal(profile.customer.status,'lead');
    assert.equal(profile.jobs.length,0);
  });

  await check('Past status remains preserved',async()=>{
    const d=await search(a,'Past Customer','past');

    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].status,'past');
    assert.equal(d.customers[0].job_count,1);

    const profile=await detail(a,ids.past);
    assert.equal(profile.customer.status,'past');
  });

  await check('Lifecycle totals remain consistent',async()=>{
    const d=await search(a,'');

    assert.deepEqual(d.summary,{
      total:4,current:2,future:1,past:1,other:0
    });
  });

  await check('Foreign media excluded from customer history',async()=>{
    const d=await detail(a,ids.promoted);

    assert.equal(d.jobs.length,1);

    const j=d.jobs[0];

    assert.equal(j.id,ids.job);
    assert.equal(j.before_count,1);
    assert.equal(j.after_count,0);
    assert.equal(j.before_reason,null);
    assert.equal(j.after_reason,'synthetic_alpha_reason');

    assert.ok(
      !JSON.stringify(d).includes('private_beta_reason')
    );
  });

  await check('Foreign customer profile refused',async()=>{
    const r=await s.call(
      'GET','/api/saas/customers/'+ids.private,
      {cookie:a.cookie}
    );

    assert.equal(r.status,404);
    assert.ok(!r.text.includes('Private Beta Record'));
  });

  await check('Foreign customer search refused',async()=>{
    const d=await search(a,'Private Beta Record');

    assert.equal(d.customers.length,0);
    assert.equal(d.summary.total,4);
  });

  await check('Reverse tenant isolation preserved',async()=>{
    const d=await search(b,'');
    assert.equal(d.summary.total,1);
    assert.equal(d.customers.length,1);
    assert.equal(d.customers[0].id,ids.private);

    const r=await s.call(
      'GET','/api/saas/customers/'+ids.promoted,
      {cookie:b.cookie}
    );

    assert.equal(r.status,404);
  });

  const summary={
    expected:9,
    completed:results.length,
    passed:results.filter(r=>r.passed).length,
    failed:results.filter(r=>!r.passed).length
  };

  fs.writeFileSync(
    path.join(
      process.env.OPRUN_EVIDENCE,
      'integrity-results.json'
    ),
    JSON.stringify({summary,results},null,2)
  );

  console.log(
    'CRM INTEGRITY SUMMARY',
    JSON.stringify(summary)
  );

  assert.equal(summary.passed,9);

}finally{
  await s.stop();
}

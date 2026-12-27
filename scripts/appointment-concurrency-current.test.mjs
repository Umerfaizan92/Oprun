import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installAppointments } from '../src/appointments.js';

test('independent appointment schedulers preserve claims and revocation', async () => {
  const dir=fs.mkdtempSync(
    path.join(os.tmpdir(),'oprun-appt-concurrency-')
  );

  const file=path.join(dir,'test.sqlite');

  const a=new Database(file);
  const b=new Database(file);

  a.pragma('journal_mode = WAL');
  b.pragma('busy_timeout = 5000');

  const org='synthetic-concurrency-owner';
  const foreign='synthetic-foreign-owner';

  const clock=Date.now();
  const revision=new Date(clock).toISOString();

  const calls=[];
  let release;
  let running;

  const install=(db,dispatch)=>{
    const app=express();
    app.use(express.json());

    return installAppointments(app,{
      db,
      env:{APPOINTMENT_SWEEP_MS:'2147483647'},
      requireSaasUser:(_q,_s,n)=>n(),
      requireSaasRole:()=> (_q,_s,n)=>n(),
      saasAudit(){},
      authorizeMutation:()=>false,
      now:()=>clock,
      dispatch
    });
  };

  try {
    const first=install(a,async payload=>{
      calls.push({scheduler:'first',...payload});

      return new Promise(resolve=>{
        release=resolve;
      });
    });

    const second=install(b,async payload=>{
      calls.push({scheduler:'second',...payload});
      return 'accepted-second-fixture';
    });

    const seed=(tenant,title)=>{
      const id=crypto.randomUUID();

      a.prepare(`
        INSERT INTO appointments(
          id,organisation_id,contact_name,
          contact_email,title,kind,starts_at,
          duration_min,status,remind_customer,
          remind_channel,remind_before_min,
          reminder_text,staff_before_min,
          created_at,updated_at
        ) VALUES(
          ?,?,'Synthetic Customer',
          'customer@example.test',?,'phone',?,
          30,'scheduled',1,'email',1440,?,
          0,?,?
        )
      `).run(
        id,tenant,title,
        new Date(clock+3600000).toISOString(),
        'Approved reminder: '+title,
        revision,revision
      );

      return id;
    };

    const attempt=(db,id)=>db.prepare(`
      SELECT * FROM appointment_reminder_attempts
      WHERE appointment_id=?
    `).get(id);

    const appointment=(db,id)=>db.prepare(`
      SELECT * FROM appointments WHERE id=?
    `).get(id);

    const pending=seed(org,'Pending transmission');

    running=first.sweep();

    assert.equal(typeof release,'function');
    assert.equal(attempt(b,pending).state,'claimed');
    assert.equal(calls.length,1);

    await second.sweep();

    assert.equal(calls.length,1);
    assert.equal(attempt(b,pending).state,'claimed');

    console.log(
      'PASS: Independent connection cannot duplicate an active claim'
    );

    const revoked=seed(org,'Revoked reminder');

    b.prepare(`
      INSERT INTO organisation_test_mode(
        organisation_id,created_by,created_at,revoked_at
      ) VALUES(?,?,?,?)
    `).run(org,'synthetic-founder',revision,revision);

    b.prepare(`
      UPDATE appointments SET staff_before_min=120
      WHERE id=?
    `).run(revoked);

    const other=seed(foreign,'Foreign workspace');

    await second.sweep();

    assert.equal(calls.length,2);
    assert.equal(calls[1].organisation_id,foreign);

    assert.equal(attempt(a,revoked),undefined);
    assert.equal(appointment(a,revoked).reminded_at,null);
    assert.equal(appointment(a,revoked).staff_alerted_at,null);

    assert.equal(attempt(a,other).state,'submitted');
    assert.ok(appointment(a,other).reminded_at);

    console.log(
      'PASS: Revocation blocks new work without blocking another tenant'
    );

    release('accepted-before-revocation-fixture');
    await running;
    running=null;

    assert.equal(attempt(b,pending).state,'submitted');

    assert.equal(
      attempt(b,pending).provider_reference,
      'accepted-before-revocation-fixture'
    );

    assert.ok(appointment(b,pending).reminded_at);

    console.log(
      'PASS: Existing in-flight submission retains reconciliation evidence'
    );

    await first.sweep();
    await second.sweep();

    assert.equal(calls.length,2);
    assert.equal(attempt(a,revoked),undefined);

    const duplicates=a.prepare(`
      SELECT organisation_id,appointment_id,COUNT(*) n
      FROM appointment_reminder_attempts
      GROUP BY organisation_id,appointment_id
      HAVING COUNT(*)>1
    `).all();

    assert.deepEqual(duplicates,[]);

    console.log(
      'PASS: No replay or duplicate durable attempts across connections'
    );

  } finally {
    if(running){
      release?.(null);
      await running.catch(()=>{});
    }

    b.close();
    a.close();

    fs.rmSync(dir,{recursive:true,force:true});
  }
});

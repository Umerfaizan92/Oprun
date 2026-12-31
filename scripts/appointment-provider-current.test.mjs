import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import express from 'express';
import crypto from 'node:crypto';
import { installAppointments } from '../src/appointments.js';

test('appointment dispatch distinguishes confirmed, uncertain and simulated outcomes', async () => {
  const db = new Database(':memory:');
  const app = express();
  app.use(express.json());

  const org = 'synthetic-appointment-owner';
  const clock = Date.now();
  const revision = new Date(clock).toISOString();

  const calls = [];
  let outcome = 'confirmed';
  let release;

  const runtime = installAppointments(app, {
    db,
    env: { APPOINTMENT_SWEEP_MS: '2147483647' },
    requireSaasUser: (_req,_res,next) => next(),
    requireSaasRole: () => (_req,_res,next) => next(),
    saasAudit() {},
    authorizeMutation: () => false,
    now: () => clock,
    dispatch: async payload => {
      calls.push(structuredClone(payload));

      if (outcome === 'pending')
        return new Promise(resolve => { release = resolve; });

      if (outcome === 'missing')
        return null;

      if (outcome === 'simulated')
        return {
          simulated: true,
          reference: 'simulated-appointment-fixture'
        };

      if (outcome === 'not_configured')
        throw Object.assign(
          new Error('Provider not configured'),
          { code: 'NOT_CONFIGURED' }
        );

      return 'accepted-provider-fixture';
    }
  });

  const seed = title => {
    const id = crypto.randomUUID();

    db.prepare(`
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
      id,org,title,
      new Date(clock+3600000).toISOString(),
      'Approved reminder: '+title,
      revision,revision
    );

    return id;
  };

  const attempt = id => db.prepare(`
    SELECT * FROM appointment_reminder_attempts
    WHERE organisation_id=? AND appointment_id=?
  `).get(org,id);

  const appointment = id => db.prepare(`
    SELECT * FROM appointments
    WHERE organisation_id=? AND id=?
  `).get(org,id);

  try {
    const confirmed = seed('Confirmed');

    await runtime.sweep();

    assert.equal(attempt(confirmed).state,'submitted');
    assert.equal(
      attempt(confirmed).provider_reference,
      'accepted-provider-fixture'
    );
    assert.ok(appointment(confirmed).reminded_at);

    assert.equal(calls.length,1);
    assert.equal(calls[0].organisation_id,org);
    assert.equal(calls[0].purpose,'appointment_reminder');
    assert.equal(calls[0].channel,'email');
    assert.equal(calls[0].contact_address,'customer@example.test');
    assert.equal(calls[0].subject,'Reminder: Confirmed');
    assert.equal(calls[0].body,'Approved reminder: Confirmed');

    await runtime.sweep();
    assert.equal(calls.length,1);

    console.log('PASS: Confirmed submission and exact approved content');

    outcome='missing';
    const missing=seed('Missing reference');

    await runtime.sweep();

    assert.equal(attempt(missing).state,'uncertain');
    assert.equal(appointment(missing).reminded_at,null);
    assert.match(
      appointment(missing).reminder_error,
      /could not be confirmed/i
    );

    await runtime.sweep();
    assert.equal(calls.length,2);

    console.log('PASS: Missing reference remains uncertain without replay');

    outcome='simulated';
    const simulated=seed('Simulated');

    await runtime.sweep();

    assert.equal(attempt(simulated).state,'submitted');
    assert.match(
      attempt(simulated).provider_reference,
      /^simulated-/
    );
    assert.equal(appointment(simulated).reminded_at,null);

    await runtime.sweep();
    assert.equal(calls.length,3);

    console.log('PASS: Simulation does not record genuine delivery');

    outcome='not_configured';
    const unavailable=seed('Unavailable');

    await runtime.sweep();

    assert.equal(attempt(unavailable).state,'not_configured');
    assert.equal(appointment(unavailable).reminded_at,null);

    await runtime.sweep();
    assert.equal(calls.length,4);

    console.log('PASS: Unconfigured provider does not record delivery');

    outcome='pending';
    const pending=seed('Pending');

    const running=runtime.sweep();

    assert.equal(typeof release,'function');
    assert.equal(attempt(pending).state,'claimed');
    assert.equal(appointment(pending).reminded_at,null);

    await runtime.sweep();
    assert.equal(calls.length,5);

    release('accepted-after-pending');
    await running;

    assert.equal(attempt(pending).state,'submitted');
    assert.equal(
      attempt(pending).provider_reference,
      'accepted-after-pending'
    );

    await runtime.sweep();
    assert.equal(calls.length,5);

    console.log('PASS: In-flight attempt cannot dispatch twice');

    const interrupted=seed('Persisted interrupted claim');

    db.prepare(`
      INSERT INTO appointment_reminder_attempts(
        id,organisation_id,appointment_id,
        appointment_revision,channel,state,claimed_at
      ) VALUES(?,?,?,?,'email','claimed',?)
    `).run(
      crypto.randomUUID(),org,interrupted,
      revision,revision
    );

    await runtime.sweep();

    assert.equal(attempt(interrupted).state,'claimed');
    assert.equal(appointment(interrupted).reminded_at,null);
    assert.equal(calls.length,5);

    console.log('PASS: Persisted unresolved claim cannot replay');

    const revoked=seed('Revoked workspace');

    db.prepare(`
      INSERT INTO organisation_test_mode(
        organisation_id,created_by,created_at,revoked_at
      ) VALUES(?,?,?,?)
    `).run(org,'synthetic-founder',revision,revision);

    db.prepare(`
      UPDATE appointments SET staff_before_min=120
      WHERE id=? AND organisation_id=?
    `).run(revoked,org);

    outcome='confirmed';

    await runtime.sweep();

    assert.equal(attempt(revoked),undefined);
    assert.equal(appointment(revoked).reminded_at,null);
    assert.equal(appointment(revoked).staff_alerted_at,null);
    assert.equal(calls.length,5);

    assert.equal(attempt(interrupted).state,'claimed');

    console.log('PASS: Revoked workspace cannot claim new reminders or staff alerts');


  } finally {
    db.close();
  }
});

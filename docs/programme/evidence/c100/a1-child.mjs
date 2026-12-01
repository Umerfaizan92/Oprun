// CP100 independent child (Claude-owned). Connects ONLY through the CP099 scratch enrolment
// (connectWorkerIdentityScratchChild) and runs actual service calls on command from the parent.
// Commands: {method,args,actor,tenant,holdMs,interrupt}. holdMs: after the service work and before COMMIT,
// announce {holding} then sleep holdMs inside the open IMMEDIATE transaction. interrupt: announce {beforeCommit}
// then block forever inside the transaction (the parent SIGKILLs). Connection failures are reported as {connectError}.
import { connectWorkerIdentityScratchChild } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';

let mode = {};
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
let db;
try {
  db = await connectWorkerIdentityScratchChild({ observe() {
    if (mode.interrupt) { process.send({ beforeCommit: true, at: Date.now() }); sleep(60_000); throw new Error('interrupt not delivered'); }
    if (mode.holdMs) { process.send({ holding: true, at: Date.now() }); sleep(mode.holdMs); }
  } });
} catch (e) {
  process.send({ connectError: e.message }, () => process.disconnect());
}
if (db) {
  let actor = 'owner', tenant = 't';
  const s = createWorkerIdentityService(db, { enabled: true, authenticatedContext: () => ({ session_id: actor, user_id: actor, organisation_id: tenant }),
    readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }) });
  process.on('message', m => {
    if (m === 'exit') { db.close(); process.disconnect(); return; }
    if (!m || !m.method) return;
    mode = { holdMs: m.holdMs ?? 0, interrupt: !!m.interrupt };
    actor = m.actor ?? 'owner'; tenant = m.tenant ?? 't';
    const t0 = Date.now();
    let r;
    try { r = { ok: true, value: s[m.method](m.args) }; } catch (e) { r = { ok: false, error: e.message }; }
    mode = {};
    process.send({ result: true, method: m.method, actor, started: t0, ended: Date.now(), ...r });
  });
  process.send({ ready: true });
}

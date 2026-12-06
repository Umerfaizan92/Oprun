import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import Database from 'better-sqlite3';

function environment() {
  const id = randomBytes(16).toString('hex'), root = '/tmp/oprun-isolated-' + id;
  return {
    PATH: '/usr/bin:/bin', NODE_ENV: 'test', PORT: '0', OPRUN_TEST_READINESS: randomBytes(32).toString('hex'),
    OPRUN_ISOLATION_MODE: 'application-v1', OPRUN_ISOLATION_ID: id, SUPERPRO_ISOLATED_PREVIEW: '1',
    DATABASE_PATH: root + '/synthetic.sqlite', UPLOAD_DIR: root + '/uploads',
  };
}

function launch(t, script, env, args = []) {
  const child = fork(script,args,{ env, stdio:['ignore','pipe','pipe','ipc'] });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  const done = once(child,'close').then(([code]) => ({ code,output }));
  const message = Promise.race([
    once(child,'message').then(([value]) => value),
    done.then(({ output }) => { throw new Error(output || 'Child stopped before readiness'); }),
  ]);
  message.catch(() => {});
  t.after(async () => { child.kill(); await done; });
  return { message,done };
}

if (process.argv[2] === 'strict-direct') {
  await import('../../src/application-isolation.js');
  const { createDb } = await import('../../src/db.js');
  const { createJobQueue } = await import('../../src/job-queue.js');
  const { createPlatformReceiptCapture } = await import('../../src/platform-receipts.js');
  const { registerPlatformReceiptWorker } = await import('../../src/platform-receipt-queue.js');
  const { createPlatformReceiptTransport } = await import('../../src/platform-receipt-transport.js');
  const { createBillingOps } = await import('../../src/billing-ops.js');
  const db = createDb(process.env.DATABASE_PATH);
  const queue = createJobQueue({ db });
  let effects = 0;
  const effect = () => { effects++; };
  const isBlocked = error => error.code === 'APPLICATION_ISOLATION_BLOCKED';
  assert.throws(() => queue.registerReceiptWorker({ poll:effect,run:effect }),isBlocked);
  assert.throws(() => registerPlatformReceiptWorker({ db,jobQueue:queue,transportFactory:effect }),isBlocked);
  assert.throws(() => createPlatformReceiptTransport({ db,queue,adapter:{ submit:effect } }),isBlocked);
  assert.throws(() => createPlatformReceiptCapture({ db,enabled:true,applySettlement:effect }),isBlocked);
  const billing = createBillingOps({ db,env:process.env,lifecycle:{ sendPaymentReceipt:effect } });
  await assert.rejects(billing.settle('invoice',{ reference:'synthetic' }),isBlocked);
  assert.equal(await queue.runOnce(),null);
  assert.equal(effects,0);
  assert.equal(db.prepare("SELECT count(*) FROM sqlite_schema WHERE name='platform_receipt_intents'").pluck().get(),0);
  db.close();
  process.send({ effects,managed:'refused',capture:'refused' });
  process.disconnect();
} else {
  test('strict application refuses receipt flags before storage and receipt routes before dispatch', async t => {
    for (const flag of ['PLATFORM_RECEIPT_CAPTURE','PLATFORM_RECEIPT_DISPATCH','PLATFORM_RECEIPT_WORKER']) {
      const env = { ...environment(),[flag]:'1' };
      const { code,output } = await launch(t,'src/server.js',env).done;
      assert.equal(code,1);
      assert.match(output,/unapproved or conflicting settings/);
      assert.equal(existsSync(env.DATABASE_PATH),false);
    }
    const env = environment();
    const { port } = await launch(t,'src/server.js',env).message;
    const base = 'http://127.0.0.1:' + port;
    for (const [method,url] of [
      ['GET','/api/operator/billing/receipt-scopes'],
      ['GET','/api/operator/billing/receipt-attention/fixture'],
      ['POST','/api/operator/billing/receipts/fixture/receipt/proposals/approval/execute'],
      ['POST','/api/admin/invoices/fixture/paid'],
      ['POST','/api/webhooks/payments/platform-stripe'],
      ['POST','/api/operator/jobs/fixture/retry'],
      ['POST','/api/saas/operational-authority/grants'],
    ]) {
      const response = await fetch(base + url,{ method,headers:{ origin:base } });
      assert.equal(response.status,403,url);
      assert.equal((await response.json()).code,'APPLICATION_ISOLATION_BLOCKED');
    }
    const db = new Database(env.DATABASE_PATH,{ readonly:true });
    assert.equal(db.prepare("SELECT count(*) FROM sqlite_schema WHERE name='platform_receipt_intents'").pluck().get(),0);
    assert.equal(db.prepare('SELECT count(*) FROM background_jobs').pluck().get(),0);
    db.close();
  });
  test('direct receipt capture, managed worker and transport adapters fail closed in strict mode', async t => {
    const child = launch(t,fileURLToPath(import.meta.url),environment(),['strict-direct']);
    assert.deepEqual(await child.message,{ effects:0,managed:'refused',capture:'refused' });
    assert.equal((await child.done).code,0);
  });
}

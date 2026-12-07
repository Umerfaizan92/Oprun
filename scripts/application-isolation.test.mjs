import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { get as httpGet } from 'node:http';
import { once } from 'node:events';
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import test from 'node:test';
import Database from 'better-sqlite3';

const uuid = () => randomBytes(16).toString('hex');
const blocked = error => error?.code === 'APPLICATION_ISOLATION_BLOCKED';

function settings(changes = {}) {
  const id = uuid(), folder = '/tmp/oprun-isolated-' + id;
  return {
    PATH: '/usr/bin:/bin', NODE_ENV: 'test', PORT: '0', OPRUN_TEST_READINESS: randomBytes(32).toString('hex'),
    OPRUN_ISOLATION_MODE: 'application-v1', OPRUN_ISOLATION_ID: id, SUPERPRO_ISOLATED_PREVIEW: '1',
    DATABASE_PATH: folder + '/synthetic.sqlite', UPLOAD_DIR: folder + '/uploads', ...changes,
  };
}

function launch(env, entry = 'src/server.js', argument) {
  const child = spawn(process.execPath, [entry,...(argument ? [argument] : [])], {
    env, stdio: ['ignore','pipe','pipe','ipc'],
  });
  let output = '';
  child.stdout.on('data',data => { output += data; });
  child.stderr.on('data',data => { output += data; });
  const completion = once(child,'close').then(([code,signal]) => ({ code,signal,output }));
  const ready = Promise.race([
    once(child,'message').then(([message]) => message),
    completion.then(({ output }) => { throw new Error(output || 'No application readiness.'); }),
  ]);
  ready.catch(() => {});
  const timeout = setTimeout(() => child.kill('SIGKILL'),25000);
  completion.then(() => clearTimeout(timeout));
  return { child, completion, ready };
}

async function start(env, entry, t) {
  const attempt = launch(env,entry);
  t.after(async () => { attempt.child.kill(); await attempt.completion; });
  const message = await attempt.ready;
  assert.equal(message.type,'oprun-test-listening');
  assert.equal(message.readiness,env.OPRUN_TEST_READINESS);
  const origin = 'http://127.0.0.1:' + message.port;
  async function call(method, url, body, headers) {
    const response = await fetch(origin + url,{
      method, redirect:'manual', headers: { origin, ...(body !== undefined && { 'content-type':'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch {}
    return { status: response.status, headers: response.headers, text, json };
  }
  return { ...attempt, call, origin };
}

async function directProbe() {
  await import('../src/application-isolation.js');
  const { createDb } = await import('../src/db.js');
  const { createJobQueue } = await import('../src/job-queue.js');
  const { createLifecycle } = await import('../src/lifecycle.js');
  const { createBillingOps } = await import('../src/billing-ops.js');
  const { createReliability } = await import('../src/reliability/index.js');
  const { createBackups } = await import('../src/reliability/backup.js');
  const { createObjectStorage } = await import('../src/object-storage.js');
  const { makeClient, restoreUploads, startUploadSync } = await import('../src/s3-files.js');
  const { createVoice } = await import('../src/comms/voice.js');
  const { createIntegrationRuntime } = await import('../src/integration-runtime.js');
  const { createPlatformPay } = await import('../src/platform-pay.js');
  const { createTenantTransports } = await import('../src/integration-transports.js');
  const { sendBrandedEmail } = await import('../src/mailer.js');
  const { sendTextMessage } = await import('../src/notify.js');
  const { generateAiText } = await import('../src/ai-provider-shim.js');
  const { get } = await import('node:http');
  const { connect } = await import('node:net');
  const { resolveTxt } = await import('node:dns/promises');
  const { spawn } = await import('node:child_process');
  const { setInterval: recurring, setTimeout: delay } = await import('node:timers/promises');
  const { setInterval: callbackInterval } = await import('node:timers');
  let calls = 0;
  const fakeTransport = async () => { calls++; throw new Error('unexpected synthetic invocation'); };
  const fakeCredentials = { RESEND_API_KEY:'synthetic-never-used', TELNYX_API_KEY:'synthetic-never-used' };
  await assert.rejects(fetch('http://127.0.0.1:9'),blocked);
  assert.throws(() => get('http://127.0.0.1:9'),blocked);
  assert.throws(() => connect(9,'127.0.0.1'),blocked);
  await assert.rejects(resolveTxt('example.invalid'),blocked);
  assert.throws(() => spawn('/bin/true'),blocked);
  assert.equal((await sendBrandedEmail(fakeCredentials,{ to:'no-send@example.test' })).reason,'application_isolation');
  assert.equal((await sendTextMessage(fakeCredentials,{ to:'+61400000000',text:'synthetic' },fakeTransport)).reason,'application_isolation');
  await assert.rejects(generateAiText({}),blocked);
  assert.throws(() => createDb('/tmp/unapproved-synthetic-path.sqlite'),blocked);
  const env = process.env, db = createDb(env.DATABASE_PATH);
  const runtime = createIntegrationRuntime({ env:fakeCredentials, fetchImpl:fakeTransport });
  await assert.rejects(runtime.requestJson('https://example.invalid'),blocked);
  const voice = createVoice({ db,env:fakeCredentials,fetchImpl:fakeTransport,credentialsFor:fakeTransport });
  await assert.rejects(voice.clickToCall('tenant-a',{ staff:'+61400000000',customer:'+61400000001' }),blocked);
  await assert.rejects(voice.handle({}),blocked);
  const backup = createBackups({ db,databasePath:env.DATABASE_PATH,env:{ BACKUP_SNAPSHOT_DIR:'/tmp/unapproved-snapshots' } });
  assert.equal((await backup.snapshot()).status,'application_isolation');
  assert.equal((await backup.verify()).status,'application_isolation');
  await assert.rejects(backup.get('opaque-snapshot'),blocked);
  assert.equal(existsSync('/tmp/unapproved-snapshots'),false);
  const storage = createObjectStorage({ env:{ OBJECT_STORAGE_MODE:'s3' },client:{ send:fakeTransport },presign:fakeTransport });
  assert.equal(storage.config.mode,'disk');
  await assert.rejects(storage.put({ organisationId:'synthetic',category:'media',body:Buffer.from('sample') }),blocked);
  await assert.rejects(storage.signedUrl({ organisationId:'synthetic',key:'fixture' }),blocked);
  await assert.rejects(makeClient(fakeCredentials),blocked);
  await assert.rejects(restoreUploads({ client:{ send:fakeTransport },dir:'/tmp/unapproved-snapshots' }),blocked);
  assert.equal(startUploadSync({ env:fakeCredentials }),null);
  const scope = createTenantTransports({ db, runtime:{ decryptBundle:fakeTransport } });
  assert.deepEqual(scope.environment('platform',fakeCredentials),{});
  assert.equal(scope.credentials('tenant-a'),null);
  await assert.rejects(scope.save('tenant-a','sms',{}),blocked);
  const lifecycle = createLifecycle({ db,env });
  assert.equal((await lifecycle.sendWelcome('tenant-a')).reason,'application_isolation');
  assert.equal(await lifecycle.runDaily(),0);
  const billing = createBillingOps({ db,env,lifecycle });
  assert.deepEqual(billing.prepareDrafts(),[]);
  assert.equal(await billing.sendDue(),0);
  assert.equal(await billing.remindOverdue(),0);
  const pay = createPlatformPay({ db,env,fetchImpl:fakeTransport,runtime:{ decryptBundle:fakeTransport } });
  await assert.rejects(pay.start({ id:'invoice' },'local','stripe'),blocked);
  const queue = createJobQueue({ db });
  queue.register('fixture.blocked',fakeTransport);
  assert.throws(() => queue.enqueue('fixture.blocked',{ secret:'synthetic' }),blocked);
  const time = new Date(Date.now()-60000).toISOString();
  const insert = db.prepare(`INSERT INTO background_jobs(id,type,organisation_id,status,attempts,run_at,locked_until,created_at,updated_at)
    VALUES (?,'fixture.blocked',?,?,?,?,?,?,?)`);
  insert.run('queued','tenant-a','queued',0,time,null,time,time);
  insert.run('failed','tenant-b','failed',1,time,null,time,time);
  insert.run('expired','tenant-b','running',2,time,time,time,time);
  const rows = () => db.prepare('SELECT * FROM background_jobs ORDER BY id').all();
  const before = rows();
  assert.equal(queue.claim(),null);
  assert.equal(await queue.runOnce(),null);
  assert.equal(queue.retry('failed'),false);
  assert.equal(queue.cancel('queued'),false);
  queue.start({ intervalMs:5 });
  const restartedWorker = createJobQueue({ db,workerId:'restarted' });
  restartedWorker.register('fixture.blocked',fakeTransport);
  assert.deepEqual(await restartedWorker.drain(),[]);
  const reliability = createReliability({ db,env,queue, databasePath:env.DATABASE_PATH, uploadRoot:env.UPLOAD_DIR,
    fetchImpl:fakeTransport, mail:fakeTransport });
  assert.equal((await reliability.tick()).reason,'application_isolation');
  reliability.start({ intervalMs:5 });
  callbackInterval(fakeTransport,5).unref();
  const iterator = recurring(5);
  assert.equal((await iterator.next()).done,true);
  await delay(40);
  assert.deepEqual(rows(),before);
  assert.equal(calls,0);
  db.close();
  process.send({ direct: true, adapterInvocations:calls, preservedJobs:before.length });
  process.disconnect();
}

if (process.argv[2] === 'direct-probe') {
  await directProbe();
} else {
  test('strict startup rejects missing identity, conflicting configuration, storage escape and unidentified existing data', async t => {
    for (const [change, reason] of [
      [{ OPRUN_ISOLATION_ID:'' },/explicit synthetic identity/],
      [{ NODE_ENV:'production' },/explicit synthetic identity/],
      [{ PREVIEW_ALLOW_SIGNUP:'yes' },/invalid synthetic signup/],
      [{ STRIPE_SECRET_KEY:'never-print-secret', RENDER_SERVICE_ID:'never-print-service' },/unapproved or conflicting/],
      [{ BACKUP_DISABLED:'0', OBJECT_STORAGE_MODE:'s3' },/unapproved or conflicting/],
      [{ SMS_VERIFICATION_ENABLED:'1', SAAS_VERIFICATION_TEST_MODE:'1' },/unapproved or conflicting/],
      [{ HTTP_PROXY:'http://unused.example.test', PUBLIC_BASE_URL:'https://unused.example.test' },/unapproved or conflicting/],
      [{ DATABASE_PATH:'/var/data/real.sqlite' },/fresh synthetic storage identity/],
      [{ UPLOAD_DIR:'/tmp/unrelated-uploads' },/fresh synthetic storage identity/],
    ]) {
      const env = settings(change);
      const result = await launch(env,'scripts/start.mjs').completion;
      assert.equal(result.code,1,result.output);
      assert.match(result.output,reason);
      assert.doesNotMatch(result.output,/never-print|\/var\/data\/real\.sqlite/);
      assert.equal(existsSync('/tmp/oprun-isolated-' + env.OPRUN_ISOLATION_ID),false);
    }
    const env = settings(), root = '/tmp/oprun-isolated-' + env.OPRUN_ISOLATION_ID;
    const target = root + '-target';
    mkdirSync(target,{ mode:0o700 });
    symlinkSync(target,root);
    const result = await launch(env).completion;
    assert.equal(result.code,1,result.output);
    assert.match(result.output,/fresh private synthetic storage directory/);
    assert.equal(existsSync(env.DATABASE_PATH),false);
  });

  test('actual server serves loopback readiness and refuses classified and unknown effects before any provider or redirect', async t => {
    const env = settings();
    const app = await start(env,'scripts/start.mjs',t);
    const health = await app.call('GET','/api/public/isolation-readiness');
    assert.equal(health.status,200,health.text);
    assert.deepEqual(health.json,{ ok:true,policy:'application-v1',storage:'fresh_synthetic',transport:'deny_outbound',
      worker:'disabled',signup:'disabled',host_preflight:'loopback_only_private_scratch',hosted_isolation:'unverified' });
    console.log('Local readiness', JSON.stringify(health.json));
    assert.match(health.headers.get('content-security-policy'),/connect-src 'self'/);
    assert.equal((await app.call('GET','/saas/sign-in.html')).status,200);
    const redirected = await app.call('GET','/office/sign-in');
    assert.equal(redirected.status,302);
    assert.equal(redirected.headers.get('location'),'/saas/operator-sign-in.html');
    assert.equal((await app.call('GET','/api/saas/me')).status,401);
    for (const [method,path] of [
      ['GET','/api/pay/fixture/paypal-return?token=opaque'], ['GET','/pay/fixture'],
      ['GET','/api/admin/website-status'], ['GET','/api/saas/integrations/oauth/google/callback?code=fixture'],
      ['GET','/api/saas/integrations/oauth/unknown/callback'], ['GET','/api/saas/integrations/oauth/tiktok/start'],
      ['HEAD','/api/pay/fixture/paypal-return'], ['POST','/api/saas/recovery/start'],
      ['POST','/api/saas/registration/start'], ['POST','/api/saas/registration/resend'],
      ['POST','/api/webhooks/payments/platform-stripe'], ['POST','/api/webhooks/payments/platform-square'],
      ['POST','/api/webhooks/telnyx'], ['POST','/api/webhooks/inbound-email'],
      ['POST','/api/saas/receptionist/telnyx/connect'], ['POST','/api/ai-tools/owner-transfer'],
      ['POST','/api/saas/video-renders'], ['POST','/api/saas/ai'], ['POST','/api/saas/mail/send'],
      ['POST','/api/saas/integrations/self-service/website/configure'], ['POST','/api/saas/growth/publish'],
      ['POST','/api/operator/reliability/backups/snapshot'], ['POST','/api/operator/reliability/backups/verify'],
      ['GET','/api/operator/reliability/storage'], ['POST','/api/admin/render/deploy'],
      ['POST','/api/admin/github/actions'], ['POST','/api/operator/jobs/example/retry'],
      ['POST','/api/operator/jobs/example/cancel'], ['GET','/api/future-effect'],
      ['GET','/api/public/%69solation-readiness'], ['OPTIONS','/api/admin/render/deploy'],
    ]) {
      const result = await app.call(method,path,method==='POST' ? {} : undefined);
      assert.equal(result.status,403,path + ' ' + result.text);
      if (method === 'HEAD') assert.equal(result.text,'',path);
      else assert.equal(result.json.code,'APPLICATION_ISOLATION_BLOCKED',path);
      assert.equal(result.headers.get('location'),null);
    }
    assert.equal((await app.call('GET','/api/health',undefined,{ origin:'https://other.example.test' })).status,403);
    const badHostStatus = await new Promise((resolve,reject) => {
      const request = httpGet(app.origin + '/api/health',{ headers:{ host:'other.example.test' } },response => {
        response.resume();
        resolve(response.statusCode);
      });
      request.on('error',reject);
    });
    assert.equal(badHostStatus,403);
    const db = new Database(env.DATABASE_PATH,{ readonly:true });
    assert.equal(db.prepare('SELECT count(*) FROM background_jobs').pluck().get(),0);
    assert.equal(db.prepare('SELECT count(*) FROM platform_pay_attempts').pluck().get(),0);
    assert.equal(db.prepare('SELECT count(*) FROM lifecycle_emails').pluck().get(),0);
    db.close();
    app.child.kill();
    await app.completion;
    const restart = await launch(env).completion;
    assert.equal(restart.code,1,restart.output);
    assert.match(restart.output,/fresh private synthetic storage directory/);
  });

  test('explicit synthetic OTP uses on-screen codes without provider fallback and sessions remain tenant-bound', async t => {
    const env = settings({ PREVIEW_ALLOW_SIGNUP:'1' });
    const app = await start(env,'src/server.js',t);
    async function signup(label, phone) {
      const initial = await app.call('POST','/api/saas/registration/start',{
        country:'GB', business_name:'Synthetic ' + label, address_line1:'1 Test Street', city:'London',
        postal_code:'SW1A 1AA', full_name:'Synthetic operator', email:label + '@example.test', phone,
        password:'Only-a-synthetic-pass-26!', confirm_password:'Only-a-synthetic-pass-26!',
        plan_id:'starter', accept_terms:true, terms_version:'terms-2026-10-26',
      });
      assert.equal(initial.status,202,initial.text);
      assert.equal(initial.json.test_mode,true);
      const { email,sms } = initial.json.delivery.test_codes;
      assert.match(email,/^\d{6}$/);
      assert.match(sms,/^\d{6}$/);
      const verified = await app.call('POST','/api/saas/registration/verify',{
        pending_id:initial.json.pending_id,email_code:email,sms_code:sms,
      });
      assert.equal(verified.status,201,verified.text);
      const login = await app.call('POST','/api/saas/login',{ email:label + '@example.test', password:'Only-a-synthetic-pass-26!' });
      assert.equal(login.status,200,login.text);
      const cookie = login.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookie);
      const workspaces = await app.call('GET','/api/saas/my-organisations',undefined,{ cookie });
      assert.equal(workspaces.status,200,workspaces.text);
      const db = new Database(env.DATABASE_PATH,{ readonly:true });
      const org = db.prepare('SELECT id FROM organisations WHERE name=?').pluck().get('Synthetic ' + label);
      db.close();
      assert.ok(org);
      return { cookie,org };
    }
    const one = await signup('one','07400 111221');
    const two = await signup('two','07400 111222');
    const result = await app.call('GET','/api/saas/me',undefined,{ cookie:one.cookie,'X-Organisation-Id':two.org });
    assert.equal(result.status,403,result.text);
    assert.doesNotMatch(result.text,new RegExp(two.org));
    assert.equal((await app.call('GET','/api/saas/me',undefined,{ cookie:one.cookie,'X-Organisation-Id':one.org })).status,200);
    const preview = '/api/saas/ai/threads?view=workforce-public-preview';
    assert.equal((await app.call('GET',preview)).status,401);
    assert.equal((await app.call('GET',preview,undefined,{cookie:one.cookie,'X-Organisation-Id':two.org})).status,403);
    const approved = await app.call('GET',preview,undefined,{cookie:one.cookie});
    assert.equal(approved.status,200,approved.text);
    assert.match(approved.headers.get('x-robots-tag'),/noindex/);
    assert.match(approved.headers.get('cache-control'),/no-store/);
    assert.equal((approved.text.match(/class="wf-preview-profile"/g)||[]).length,13);
    assert.doesNotMatch(approved.text, /Synthetic one|one@example.test|Synthetic two|two@example.test/);
    assert.equal((await app.call('GET',preview+'&view=workforce-portrait',undefined,{cookie:one.cookie})).status,403);
    assert.equal((await app.call('GET','/api/saas/ai/threads?view=workforce-intro&agent=unknown',undefined,{cookie:one.cookie})).status,404);
    assert.equal((await app.call('HEAD','/api/saas/ai/threads?view=workforce-intro&agent=mira-ellison',undefined,{cookie:one.cookie})).status,200);
    assert.equal((await app.call('HEAD','/saas/media/demos/oprun-brand.webm')).status,200);
    assert.equal((await app.call('GET','/api/saas/ai/threads',undefined,{cookie:one.cookie})).status,403);
    if (process.env.OPRUN_CENTRAL166_OUTPUT) {
      const {chromium}=await import('playwright');
      const {join}=await import('node:path');
      const browser=await chromium.launch();
      try {
        for(const [width,height,colorScheme] of [[1440,900,'dark'],[820,1050,'light'],[390,844,'dark']]) {
          const context=await browser.newContext({viewport:{width,height},colorScheme,reducedMotion:'reduce'});
          try {
            const [name,value]=one.cookie.split('=');
            await context.addCookies([{name,value,url:app.origin}]);
            const page=await context.newPage();
            await page.goto(app.origin+preview);
            assert.equal(await page.locator('.wf-preview-profile').count(),13);
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
            await page.screenshot({path:join(process.env.OPRUN_CENTRAL166_OUTPUT,'private-public-workforce-'+width+'.png')});
            const guide=page.locator('#mira-ellison');
            await guide.locator('summary').click();
            const player=guide.locator('video');
            assert.equal(await player.evaluate(video=>video.paused && !video.autoplay && video.preload==='none'),true);
            await player.evaluate(video=>video.play());
            await page.waitForFunction(()=>document.querySelector('#mira-ellison video').currentTime > 0.2);
            await page.waitForFunction(()=>document.querySelector('#mira-ellison track').track.activeCues?.length);
            await player.evaluate(video=>video.pause());
            await player.screenshot({path:join(process.env.OPRUN_CENTRAL166_OUTPUT,'private-public-playback-'+width+'.png')});
          } finally { await context.close(); }
        }
      } finally { await browser.close(); }
    }
  });

  test('direct adapters, native transports, worker claims, retry and scheduled operations fail closed', async () => {
    const attempt = launch(settings(),'scripts/application-isolation.test.mjs','direct-probe');
    const message = await attempt.ready;
    assert.deepEqual(message,{ direct:true,adapterInvocations:0,preservedJobs:3 });
    console.log('Direct adapter and worker evidence', JSON.stringify(message));
    const result = await attempt.completion;
    assert.equal(result.code,0,result.output);
  });
}

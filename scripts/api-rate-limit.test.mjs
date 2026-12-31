import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './test-server.mjs';

async function withServer(limit, run) {
  const server = await startServer({
    API_RATE_LIMIT_TEST: String(limit)
  });

  try {
    await run(server);
  } finally {
    await server.stop();
  }
}

async function assertLimited(response) {
  assert.equal(response.status, 429);
  assert.match(
    response.headers.get('content-type') || '',
    /application\/json/
  );

  const seconds = Number(
    response.headers.get('retry-after')
  );

  assert.ok(Number.isInteger(seconds));
  assert.ok(seconds >= 1 && seconds <= 900);
  assert.equal(
    response.headers.get('cache-control'),
    'no-store'
  );

  const data = await response.json();

  assert.equal(data.ok, false);
  assert.equal(data.error_code, 'API_RATE_LIMIT');
  assert.equal(data.retry_after_seconds, seconds);
  assert.equal(typeof data.error, 'string');
}

test('Shared API limit preserves authentication and returns structured errors', async () => {
  await withServer(3, async server => {
    for (let i = 0; i < 3; i++) {
      const response = await fetch(
        server.base + '/api/operator/me'
      );

      assert.equal(response.status, 401);

      const data = await response.json();

      assert.equal(
        data.code,
        'PLATFORM_SESSION_MISSING'
      );
    }

    for (let i = 0; i < 2; i++) {
      await assertLimited(
        await fetch(server.base + '/api/operator/me')
      );
    }
  });
});

test('Changing API routes cannot bypass the shared limit', async () => {
  await withServer(3, async server => {
    const requests = [
      ['/api/operator/me', 401],
      ['/api/public/preview-status', 200],
      ['/api/operator/me', 401]
    ];

    for (const [path, status] of requests) {
      const response = await fetch(server.base + path);
      assert.equal(response.status, status);
      await response.text();
    }

    await assertLimited(
      await fetch(server.base + '/api/public/preview-status')
    );

    await assertLimited(
      await fetch(server.base + '/api/operator/me')
    );
  });
});

test('Telnyx webhook remains exempt but refuses unconfigured verification', async () => {
  await withServer(1, async server => {
    const first = await fetch(
      server.base + '/api/operator/me'
    );

    assert.equal(first.status, 401);
    await first.text();

    await assertLimited(
      await fetch(server.base + '/api/operator/me')
    );

    const response = await fetch(
      server.base + '/api/webhooks/telnyx',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json'
        },
        body: '{}'
      }
    );

    assert.equal(response.status, 503);

    const data = await response.json();

    assert.equal(data.ok, false);
    assert.match(data.error, /verification is not configured/i);
  });
});

test('Communications voice webhook remains exempt and rejects unsigned requests', async () => {
  await withServer(1, async server => {
    const first = await fetch(
      server.base + '/api/operator/me'
    );

    assert.equal(first.status, 401);
    await first.text();

    await assertLimited(
      await fetch(server.base + '/api/operator/me')
    );

    const response = await fetch(
      server.base +
      '/api/webhooks/communications/telnyx-voice/synthetic-test',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json'
        },
        body: '{}'
      }
    );

    assert.equal(response.status, 401);

    const data = await response.json();

    assert.equal(data.ok, false);
    assert.match(data.error, /invalid webhook signature/i);
  });
});

test("Public referral and static routes enforce visitor limits",async()=>{
  await withServer(3,async s=>{
    for(let i=0;i<300;i++){
      const r=await fetch(s.base+"/r/invalid-fixture",{
        redirect:"manual"
      });
      assert.equal(r.status,302);
      await r.text();
    }

    const referral=await fetch(s.base+"/r/invalid-fixture",{
      redirect:"manual"
    });
    assert.equal(referral.status,429);

    const favicon=await fetch(s.base+"/favicon.ico");
    assert.equal(favicon.status,429);

    const media=await fetch(s.base+"/m/invalid-fixture");
    assert.equal(media.status,404);
  });
});

test("Signed public media has a separate request budget",async()=>{
  await withServer(3,async s=>{
    for(let i=0;i<600;i++){
      const r=await fetch(s.base+"/m/invalid-fixture");
      assert.equal(r.status,404);
      await r.text();
    }

    const r=await fetch(s.base+"/m/invalid-fixture");
    assert.equal(r.status,429);
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('public review and signed referral links coexist without interception', async () => {
  const s = await startServer();

  try {
    const owner = await seedOwner(s);
    const db = new Database(s.dbPath);

    const issue = (kind, expires, outcome = null) => {
      const token = randomBytes(24).toString('base64url');
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO customer_links
        (id,token_hash,organisation_id,kind,
         document_id,channels,sent_at,expires_at,
         outcome,used_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `).run(
        randomUUID(),
        createHash('sha256').update(token).digest('hex'),
        owner.org,
        kind,
        randomUUID(),
        '',
        now,
        expires,
        outcome,
        outcome ? now : null
      );

      return token;
    };

    const future = new Date(
      Date.now() + 86400000
    ).toISOString();

    const past = new Date(
      Date.now() - 86400000
    ).toISOString();

    let valid, expired, superseded, quote;

    try {
      valid = issue('review', future);
      expired = issue('review', past);
      superseded = issue('review', future, 'superseded');
      quote = issue('quote', future);
    } finally {
      db.close();
    }

    const get = token => fetch(
      s.base + '/r/' + token,
      { redirect: 'manual' }
    );

    const review = await get(valid);

    assert.equal(review.status, 200);
    assert.match(await review.text(), /name="rating"/);
    assert.equal(review.headers.get('location'), null);
    assert.equal(review.headers.get('set-cookie'), null);
    assert.equal(review.headers.get('cache-control'), 'no-store');
    assert.equal(review.headers.get('referrer-policy'), 'no-referrer');
    console.log('PASS: existing customer review URL');

    for (const token of [expired, superseded]) {
      const r = await get(token);
      assert.equal(r.status, 410);
      assert.equal(r.headers.get('set-cookie'), null);
    }

    console.log('PASS: expired and superseded reviews');

    for (const token of [
      quote,
      randomBytes(24).toString('base64url')
    ]) {
      const r = await get(token);
      assert.equal(r.status, 404);
      assert.equal(r.headers.get('set-cookie'), null);
    }

    console.log('PASS: unknown and wrong-kind tokens');


    const post = (token, rating, comment) => fetch(
      s.base + '/r/' + token,
      {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          rating: String(rating),
          comment
        })
      }
    );

    const readReview = token => {
      const db = new Database(s.dbPath, { readonly: true });
      try {
        return db.prepare(`
          SELECT l.outcome, l.used_at,
                 r.rating, r.comment,
                 r.organisation_id
          FROM customer_links l
          LEFT JOIN tenant_customer_reviews r
            ON r.link_id = l.id
          WHERE l.token_hash = ?
        `).all(
          createHash('sha256').update(token).digest('hex')
        );
      } finally {
        db.close();
      }
    };

    for (const rating of [0, 6, 2.5]) {
      const invalid = await post(valid, rating, 'Invalid rating');
      assert.equal(invalid.status, 200);
      assert.match(await invalid.text(), /Choose a rating/);
      assert.equal(readReview(valid)[0].used_at, null);
      assert.equal(readReview(valid)[0].rating, null);
    }

    console.log('PASS: invalid ratings cannot consume token');

    const submitted = await post(
      valid, 5, 'Synthetic qualification review'
    );

    assert.equal(submitted.status, 200);
    assert.match(await submitted.text(), /Thank you for your feedback/);

    const saved = readReview(valid);

    assert.equal(saved.length, 1);
    assert.equal(saved[0].rating, 5);
    assert.equal(saved[0].comment, 'Synthetic qualification review');
    assert.equal(saved[0].organisation_id, owner.org);
    assert.equal(saved[0].outcome, 'reviewed');
    assert.ok(saved[0].used_at);

    console.log('PASS: tenant-bound review persisted');

    const replay = await post(valid, 1, 'Replay attempt');
    assert.equal(replay.status, 200);
    assert.match(await replay.text(), /Thank you for your feedback/);
    assert.deepEqual(readReview(valid), saved);

    console.log('PASS: replay cannot change recorded review');

    for (const token of [expired, superseded]) {
      const refused = await post(token, 5, 'Closed token');
      assert.equal(refused.status, 410);
      assert.equal(readReview(token)[0].rating, null);
    }

    for (const token of [
      quote,
      randomBytes(24).toString('base64url')
    ]) {
      const refused = await post(token, 5, 'Unknown token');
      assert.equal(refused.status, 404);
    }

    assert.equal(readReview(quote)[0].used_at, null);

    console.log('PASS: closed and wrong-kind submissions refused');

    const me = await s.call(
      'GET',
      '/api/saas/referrals/me',
      { cookie: owner.cookie }
    );

    assert.equal(me.status, 200);

    const d = me.json.data || me.json;
    const token = d.link.split('/r/')[1];

    const referral = await get(token);
    assert.equal(referral.status, 302);
    assert.match(
      referral.headers.get('location'),
      new RegExp('ref=' + d.code)
    );

    assert.match(
      referral.headers.get('set-cookie') || '',
      /oprun_ref=.*HttpOnly/i
    );

    console.log('PASS: signed referral URL');

    const qr = await get(token + '?via=qr');
    assert.equal(qr.status, 302);

    assert.match(
      qr.headers.get('set-cookie') || '',
      /~qr/
    );

    console.log('PASS: QR attribution');

    const forged = await get(
      d.code + '.AAAAAAAAAAAAAAAA'
    );

    assert.equal(forged.status, 302);
    assert.equal(
      forged.headers.get('location'),
      '/saas/create-account.html'
    );
    assert.equal(forged.headers.get('set-cookie'), null);

    console.log('PASS: forged referral refused');

  } finally {
    await s.stop();
  }
});

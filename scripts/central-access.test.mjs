// CENTRAL-269: individual OPRUN CENTRAL staff identities, one-time-code replay protection, sessions and passkeys.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './test-server.mjs';

function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}
function unusedCode(secret, used) {
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now + 1, now - 1]) if (!used.has(step)) { used.add(step); return totp(secret, step * 30000 + 1000); }
  throw new Error('no unused step');
}
// Minimal CBOR encoder for the software authenticator.
function cbor(v) {
  const head = (mt, n) => n < 24 ? Buffer.from([mt << 5 | n]) : n < 256 ? Buffer.from([mt << 5 | 24, n]) : Buffer.from([mt << 5 | 25, n >> 8, n & 255]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error('type');
}
const b64u = (b) => Buffer.from(b).toString('base64url');
function authenticator(origin) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' }), credId = crypto.randomBytes(16), rpHash = crypto.createHash('sha256').update(new URL(origin).hostname).digest();
  let counter = 0;
  const client = (type, challenge, o = origin) => Buffer.from(JSON.stringify({ type, challenge, origin: o, crossOrigin: false }));
  return {
    id: b64u(credId),
    create(challenge, o) {
      const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
      const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
      const ad = Buffer.concat([rpHash, Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, credId, cose]);
      return { id: b64u(credId), response: { clientDataJSON: b64u(client('webauthn.create', challenge, o)), attestationObject: b64u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) } };
    },
    get(challenge, { o, count } = {}) {
      counter = count ?? counter + 1; const c = Buffer.alloc(4); c.writeUInt32BE(counter);
      const ad = Buffer.concat([rpHash, Buffer.from([0x05]), c]), cd = client('webauthn.get', challenge, o);
      const sig = crypto.sign('sha256', Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]), { key: privateKey, dsaEncoding: 'der' });
      return { id: b64u(credId), response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig), userHandle: null } };
    },
  };
}
const post = (s, path, body, headers = {}) => fetch(s.base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const sessionOf = (r) => ({ 'x-platform-session': /sp_operator=([^;]+)/.exec(r.headers.get('set-cookie'))[1] });

async function invitedStaff(s, used, full = true) {
  const key = { 'x-admin-key': s.adminKey };
  const inv = await s.call('POST', '/api/operator/staff/invitations', { headers: key, body: { email: 'support.lead@oprun.example', name: 'Support Lead', role: 'support', grants: ['support.read'] } });
  assert.equal(inv.status, 201, inv.text); assert.match(inv.json.invite_url, /\/office\/staff-invite\.html#token=/);
  const token = inv.json.invite_url.split('#token=')[1];
  assert.equal((await s.call('GET', '/api/operator/staff/invitations', { headers: key })).json.invitations[0].email, 'support.lead@oprun.example');
  const acc = await (await post(s, '/api/operator/staff/invitations/accept', { token, password: 'a-long-staff-passphrase' })).json();
  assert.ok(acc.ok && acc.secret && /^<svg/.test(acc.qr_svg));
  if (full) assert.equal((await post(s, '/api/operator/staff/invitations/confirm', { token, code: '000000' })).status, 401);
  const conf = await (await post(s, '/api/operator/staff/invitations/confirm', { token, code: unusedCode(acc.secret, used) })).json();
  assert.equal(conf.recovery_codes.length, 10);
  if (full) assert.equal((await post(s, '/api/operator/staff/invitations/accept', { token, password: 'a-long-staff-passphrase' })).status, 400, 'an invitation works once');
  return { token, secret: acc.secret };
}

test('invited staff enrol themselves; a sign-in code is accepted once; sessions can be ended', async () => {
  const s = await startServer();
  try {
    const used = new Set(), { secret } = await invitedStaff(s, used);
    const code = unusedCode(secret, used), body = { email: 'support.lead@oprun.example', password: 'a-long-staff-passphrase', code };
    const first = await post(s, '/api/operator/staff/login', body);
    assert.equal(first.status, 200);
    assert.equal((await post(s, '/api/operator/staff/login', body)).status, 401, 'a replayed code is refused');
    const second = await post(s, '/api/operator/staff/login', { ...body, code: unusedCode(secret, used) });
    assert.equal(second.status, 200);
    const a = sessionOf(first), b = sessionOf(second);
    assert.equal((await s.call('GET', '/api/operator/me/sessions', { headers: a })).json.sessions.length, 2);
    assert.equal((await s.call('POST', '/api/operator/staff/invitations', { headers: a, body: { email: 'x@oprun.example', name: 'X Person', role: 'support', grants: ['support.read'] } })).status, 403, 'only the Founder invites');
    assert.equal((await s.call('POST', '/api/operator/me/sessions/revoke-others', { headers: a, body: {} })).json.ended, 1);
    assert.equal((await s.call('GET', '/api/operator/me', { headers: b })).status, 401, 'the other session ended');
    assert.equal((await s.call('GET', '/api/operator/me', { headers: a })).status, 200);
    const me = (await s.call('GET', '/api/operator/me', { headers: a })).json;
    const uid = me.user?.id || me.id || me.platform?.id;
    assert.equal((await s.call('POST', `/api/operator/staff/${uid}/revoke-sessions`, { headers: { 'x-admin-key': s.adminKey }, body: {} })).json.ended, 1);
    assert.equal((await s.call('GET', '/api/operator/me', { headers: a })).status, 401, 'the Founder ended the last session');
  } finally { await s.stop(); }
});

test('passkeys: step-up to add, verified sign-in, single-use challenges, origin and counter checks', async () => {
  const s = await startServer();
  try {
    const used = new Set(), { secret } = await invitedStaff(s, used, false);
    const login = await post(s, '/api/operator/staff/login', { email: 'support.lead@oprun.example', password: 'a-long-staff-passphrase', code: unusedCode(secret, used) });
    const h = sessionOf(login), auth = authenticator(s.base);
    assert.equal((await s.call('POST', '/api/operator/passkeys/register/options', { headers: { 'x-admin-key': s.adminKey }, body: {} })).status, 403, 'the shared key cannot own a passkey');
    let o = (await s.call('POST', '/api/operator/passkeys/register/options', { headers: h, body: {} })).json.publicKey;
    assert.equal(o.authenticatorSelection.userVerification, 'required');
    assert.equal((await s.call('POST', '/api/operator/passkeys/register', { headers: h, body: { code: '000000', credential: auth.create(o.challenge) } })).status, 401, 'adding needs a current code');
    o = (await s.call('POST', '/api/operator/passkeys/register/options', { headers: h, body: {} })).json.publicKey;
    const reg = await s.call('POST', '/api/operator/passkeys/register', { headers: h, body: { name: 'Laptop', code: unusedCode(secret, used), credential: auth.create(o.challenge) } });
    assert.equal(reg.status, 201, reg.text);
    let lo = (await (await post(s, '/api/operator/passkeys/login/options', {})).json()).publicKey;
    assert.equal((await post(s, '/api/operator/passkeys/login', { credential: auth.get(lo.challenge, { o: 'https://evil.example' }) })).status, 401, 'another origin is refused');
    const ok = await post(s, '/api/operator/passkeys/login', { credential: auth.get(lo.challenge) });
    assert.equal(ok.status, 200);
    assert.equal((await s.call('GET', '/api/operator/me', { headers: sessionOf(ok) })).status, 200, 'the passkey session works');
    assert.equal((await post(s, '/api/operator/passkeys/login', { credential: auth.get(lo.challenge) })).status, 401, 'a challenge works once');
    lo = (await (await post(s, '/api/operator/passkeys/login/options', {})).json()).publicKey;
    assert.equal((await post(s, '/api/operator/passkeys/login', { credential: auth.get(lo.challenge, { count: 1 }) })).status, 401, 'a cloned authenticator (counter went back) is refused');
    assert.equal((await s.call('GET', '/api/operator/passkeys', { headers: h })).json.passkeys[0].name, 'Laptop');
  } finally { await s.stop(); }
});

test('shared-key operator sign-in accepts each authenticator code once', async () => {
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
  const s = await startServer({ OPERATOR_TOTP_SECRET: secret });
  try {
    const code = totp(secret), body = { key: s.adminKey, code };
    const first = await post(s, '/api/operator/login', body);
    assert.equal(first.status, 200, await first.clone().text());
    assert.equal((await post(s, '/api/operator/login', body)).status, 401, 'a replayed code is refused');
  } finally { await s.stop(); }
});

import {BRAND} from '../src/brand.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderEmail,platformBrand,tenantBrandFor} from '../src/email-templates.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {sendSaasVerificationEmail} from '../src/mailer.js';
test('tenant email logo is bounded, tenant-bound and falls back safely', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-logo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const org = randomUUID(), other = randomUUID(), name = randomUUID() + '.png';
  const directory = path.join(root, 'branding', org);
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, name);
  const protectedFile = path.join(root, 'protected.png');
  const valid = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1r8AAAAASUVORK5CYII=', 'base64');
  fs.writeFileSync(protectedFile, valid);
  const managed = '/api/saas/branding/logo/' + org + '/' + name;
  let logo = managed;
  const db = { prepare() { return { get(id) {
    assert.equal(id, org);
    return { name: 'Synthetic business', logo };
  } }; } };
  const brand = () => tenantBrandFor(db, root, org);
  const refused = (reason) => {
    const b = brand();
    assert.deepEqual(b.attachments, [], reason);
    assert.equal(b.logoSrc, '', reason);
    assert.equal(b.name, 'Synthetic business');
    const rendered = renderEmail(b, { heading: 'Test email' });
    assert.match(rendered.html, /Synthetic business/);
    assert.doesNotMatch(rendered.html, /cid:brandlogo/);
  };

  fs.writeFileSync(file, valid);
  assert.deepEqual(brand().attachments, [{ filename: name, content: valid.toString('base64'), contentId: 'brandlogo' }]);
  assert.equal(brand().logoSrc, 'cid:brandlogo');
  for (const source of ['/api/saas/branding/logo/' + other + '/' + name, 'https://example.invalid/' + name, managed + '?x=1']) {
    logo = source;
    refused('non-canonical or wrong tenant URL');
  }
  logo = managed;
  fs.unlinkSync(file);
  refused('missing file');
  fs.symlinkSync(protectedFile, file);
  refused('symlink');
  fs.unlinkSync(file);
  fs.linkSync(protectedFile, file);
  refused('hard link');
  fs.unlinkSync(file);
  fs.mkdirSync(file);
  refused('directory');
  fs.rmdirSync(file);
  if (process.platform !== 'win32') {
    execFileSync('mkfifo', [file]);
    refused('FIFO');
    fs.unlinkSync(file);
  }
  for (const bytes of [Buffer.alloc(0), Buffer.from('not an image'), Buffer.alloc(1_000_000)]) {
    fs.writeFileSync(file, bytes);
    refused('empty, invalid or oversized image');
  }
  fs.writeFileSync(file, valid);
  const read = fs.readSync;
  const mutation = t.mock.method(fs, 'readSync', (...args) => {
    const n = read(...args);
    fs.truncateSync(file, valid.length - 1);
    return n;
  });
  try { refused('file changed during read'); } finally { mutation.mock.restore(); }
  fs.writeFileSync(file, valid);
  const moved = directory + '-moved';
  fs.renameSync(directory, moved);
  fs.symlinkSync(moved, directory);
  refused('symlinked tenant directory');
  fs.unlinkSync(directory);
  fs.renameSync(moved, directory);
  const branding = path.dirname(directory);
  fs.renameSync(branding, branding + '-moved');
  fs.symlinkSync(branding + '-moved', branding);
  refused('symlinked branding directory');
  fs.unlinkSync(branding);
  fs.renameSync(branding + '-moved', branding);
  assert.deepEqual(fs.readFileSync(protectedFile), valid);
  assert.equal(brand().logoSrc, 'cid:brandlogo');
});

test('email frame preserves branded actions, plain text and escaped private values',()=>{
 const result=renderEmail(platformBrand({PUBLIC_BASE_URL:'https://example.test'}),{heading:'Join <team>',paragraphs:['Welcome & verify'],facts:[['Code','123456']],button:{label:'Continue',url:'https://example.test/invite#private'},notes:['Expires in 10 minutes']});
 assert.match(result.html,/Join &lt;team&gt;/);assert.ok(result.html.includes('border-top:4px solid '+BRAND.colors.gold),'MB-12: the brand gold from src/brand.js');assert.match(result.html,/<img src="https:\/\/example\.test\/saas\/oprun-icon-192\.png" alt="Oprun"/,'the approved mark is used without redrawing');assert.match(renderEmail({...platformBrand({}),logoSrc:''},{heading:'Fallback'}).html,/>O<\/td>/,'the existing text fallback remains available');assert.match(result.html,/https:\/\/example.test\/invite#private/);
 assert.match(result.text,/Code: 123456/);assert.match(result.text,/Continue: https:\/\/example.test\/invite#private/);
 assert.doesNotMatch(renderEmail({name:'Business',color:'#000000'},{heading:'Review',button:{label:'Open',url:'javascript:alert(1)'}}).html,/javascript:/);
 assert.match(renderEmail({name:'Business',color:'#000000'},{heading:'Review',button:{label:'Open',url:'https://example.test'}}).html,/color:#ffffff;text-decoration:none/);
});

test('registration sender stays scoped to registration and never falls back when rejected', async (t) => {
  const senders = [];
  let rejectedSender;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { from } = JSON.parse(options.body);
    senders.push(from);
    if (from === rejectedSender) {
      return Response.json({ name: 'validation_error', message: 'Sender domain is not verified' }, { status: 403 });
    }
    return Response.json({ id: 'receipt' });
  });
  const env = {
    RESEND_API_KEY: 'fixture-resend-key',
    SAAS_REGISTRATION_FROM: 'security@oprun.ai',
    SAAS_VERIFY_FROM: 'Existing Security <security@example.test>',
    NOTIFY_FROM: 'Notifications <notifications@example.test>'
  };
  const message = { to: 'recipient@example.test', code: '123456', businessName: 'Example' };
  const registration = { ...message, registration: true };

  await sendSaasVerificationEmail(env, registration);
  await sendSaasVerificationEmail(env, message);
  await sendSaasVerificationEmail({ ...env, SAAS_REGISTRATION_FROM: '' }, registration);
  rejectedSender = 'Oprun AI Security <security@oprun.ai>';
  await assert.rejects(sendSaasVerificationEmail(env, registration), /Sender domain is not verified/);
  assert.deepEqual(await sendSaasVerificationEmail({ ...env, SAAS_REGISTRATION_FROM: 'invalid' }, registration), {
    sent: false, reason: 'sender_not_configured'
  });
  assert.deepEqual(senders, [rejectedSender, env.SAAS_VERIFY_FROM, env.SAAS_VERIFY_FROM, rejectedSender]);
});

test('verification uses the dedicated outbound key and retains legacy compatibility', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push({
      authorization: new Headers(options.headers).get('authorization'),
      message: JSON.parse(options.body)
    });
    return Response.json({ id: 'fixture-receipt' });
  });
  const from = 'Oprun AI Security <security@oprun.ai>';
  const env = {
    RESEND_API_KEY: 'fixture-legacy-key',
    RESEND_OUTBOUND_API_KEY: 'fixture-outbound-key',
    SAAS_VERIFY_FROM: from,
    SAAS_REGISTRATION_FROM: from
  };
  const message = { to: 'recipient@example.test', code: '123456', businessName: 'Account recovery' };

  assert.equal((await sendSaasVerificationEmail(env, { ...message, recovery: true })).sent, true);
  assert.equal((await sendSaasVerificationEmail(env, { ...message, registration: true })).sent, true);
  assert.equal((await sendSaasVerificationEmail({ ...env, RESEND_OUTBOUND_API_KEY: '' }, message)).sent, true);
  assert.deepEqual(requests.map(({authorization, message}) => [authorization, message.from]), [
    ['Bearer fixture-outbound-key', from],
    ['Bearer fixture-outbound-key', from],
    ['Bearer fixture-legacy-key', from]
  ]);
  const recovery = requests[0].message;
  assert.equal(recovery.subject, 'Your Oprun password recovery code');
  assert.match(recovery.html, /Recover your account/);
  assert.match(recovery.text, /Recovery code: 123456/);
  assert.match(recovery.text, /^Recovery code: 123456\n/, 'MB-25: the code is the first line of the plain-text email');
  assert.doesNotMatch(recovery.html.split('<table')[0], /123456/);
  assert.match(recovery.html, /<img src="https:\/\/www\.oprun\.ai\/saas\/oprun-icon-192\.png" alt="Oprun"/, 'platform email uses the approved logo asset');
  assert.match(recovery.html.replace(/<img[^>]*>/g, ''), /123456/, 'the recovery code remains readable when logo images are blocked');
  assert.match(recovery.html, /Trust Center/);
  assert.match(requests[1].message.text, /Verification code: 123456/);
});

test('T-189: enquiry alerts come from the enquiries address, look professional and carry the confidentiality notice', async (t) => {
  const { enquirySender, sendBrandedEmail } = await import('../src/mailer.js');
  assert.equal(enquirySender({ SAAS_VERIFY_FROM: 'Oprun AI Security <security@oprun.ai>' }), 'Oprun Enquiries <inquiry@oprun.ai>');
  assert.equal(enquirySender({ ENQUIRY_FROM: 'Enquiries <inquiry@oprun.ai>', SAAS_VERIFY_FROM: 'security@oprun.ai' }), 'Enquiries <inquiry@oprun.ai>');
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_u, o) => { sent.push(JSON.parse(o.body)); return Response.json({ id: 'e1' }); });
  const r = renderEmail(platformBrand({ PUBLIC_BASE_URL: 'https://www.oprun.ai', SUPERPRO_POSTAL_ADDRESS: 'PO Box 1, Perth WA 6000' }), { eyebrow: 'New enquiry', heading: 'New call from Sam · ENQ-1', facts: [['Enquiry number', 'ENQ-1'], ['Mobile', '0412 345 678'], ['Summary', 'Bull bar <polish>']], callout: { tone: 'warning', text: 'Reply waiting for approval.' }, button: { label: 'Review', url: 'https://www.oprun.ai/saas/workspace.html#approvals' }, confidential: true, audience: 'You are an owner.' });
  assert.match(r.html, /NEW ENQUIRY|New enquiry/); assert.match(r.html, /Bull bar &lt;polish&gt;/); assert.match(r.html, /Australian Privacy Principles/); assert.match(r.html, /PO Box 1, Perth WA 6000/);
  assert.match(r.text, /Mobile: 0412 345 678/); assert.match(r.text, /Confidential\./);
  const res = await sendBrandedEmail({ RESEND_API_KEY: 'k', SAAS_VERIFY_FROM: 'Oprun AI Security <security@oprun.ai>' }, { to: 'owner@example.test', subject: 'New call', rendered: r, kind: 'enquiry' });
  assert.equal(res.sent, true); assert.equal(sent[0].from, 'Oprun Enquiries <inquiry@oprun.ai>');
});

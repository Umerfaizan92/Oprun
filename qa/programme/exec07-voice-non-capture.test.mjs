import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createVoice } from '../../src/comms/voice.js';

test('a supported ordinary forward stays on the subscriber account without capture', async t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const actions = [];
  const voice = createVoice({
    db, env:{ TELNYX_API_KEY:'synthetic-platform-key' },
    orgForNumber: () => 'tenant', profileFor: () => ({ hours:'24/7', language:'fr' }),
    credentialsFor: org => org === 'tenant' ? {api_key:'synthetic-subscriber-key'} : null,
    recordInbound: () => {},
    async fetchImpl(url, options) {
      actions.push([new URL(url).pathname.split('/').at(-1),options.headers.authorization]);
      return new Response('{}');
    },
  });
  voice.setSettings('tenant',{ mode:'forward', transfer_number:'+61400000001', recording_notice:true },'synthetic-owner');
  let id = 0;
  const send = (type,tenantOrg) => voice.handle({ id:String(++id), event_type:type,
    payload:{call_control_id:'synthetic-call',direction:'incoming',from:'+61400000002',to:'+61800000000'} },{tenantOrg});
  await send('call.initiated','tenant');
  await send('call.answered','foreign');
  assert.deepEqual(actions,[['answer','Bearer synthetic-subscriber-key']]);
  await send('call.answered','tenant');
  await send('call.answered','tenant');
  assert.deepEqual(actions,[['answer','Bearer synthetic-subscriber-key'],['transfer','Bearer synthetic-subscriber-key']]);
  assert.equal(voice.call('synthetic-call').transferred_to_human,1);
  assert.equal(db.prepare('SELECT count(*) FROM voice_consent_refusals WHERE organisation_id=?').pluck().get('tenant'),1);
});

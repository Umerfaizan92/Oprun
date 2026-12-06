import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createVoice } from '../src/comms/voice.js';

function fixture(t, mode) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const calls = [];
  const voice = createVoice({
    db,
    env: { TELNYX_API_BASE_URL: 'http://127.0.0.1:18082', TELNYX_API_KEY: 'synthetic',
      TELNYX_AI_ASSISTANT_ID: 'synthetic', TELNYX_TRANSCRIPTION_LANGUAGE: 'fr' },
    orgForNumber: () => 'synthetic-tenant', profileFor: () => ({ business_name: 'Synthetic', language: 'fr' }),
    recordInbound: () => {},
    async fetchImpl(url, options) {
      calls.push({ action: new URL(url).pathname.split('/').at(-1), payload: JSON.parse(options.body) });
      return new Response('{}', { status: 200 });
    },
  });
  voice.setSettings('synthetic-tenant', { mode, recording_notice: mode === 'assistant' }, 'synthetic-owner');
  let eventId = 0;
  function event(type, extra = {}) {
    return voice.handle({ id: String(++eventId), event_type: type, payload: {
      call_control_id: 'synthetic-call', direction: 'incoming', from: '+61400000000', to: '+61800000000', ...extra,
    } });
  }
  return { calls, event, db, voice };
}

for (const mode of ['assistant', 'voicemail']) {
  test(`STRICT blocks capture and retains scoped evidence without reviewed wording (${mode})`, async t => {
    const f = fixture(t, mode);
    await f.event('call.initiated');
    await f.event('call.answered');
    const speech = f.calls.find(call => call.action === 'speak');
    assert.ok(speech, 'non-recording fallback can still speak');
    assert.doesNotMatch(speech.payload.payload, /transcribed|after the tone/i);
    const staleGreeting = Buffer.from(JSON.stringify({ v: 'sp-voice', stage: 'voicemail_greeting' })).toString('base64');
    await f.event('call.speak.ended', { client_state: staleGreeting });
    await f.event('call.transcription', { transcription_data: { transcript: 'Synthetic content' } });
    await f.event('call.recording.saved', { recording_urls: { mp3: 'https://example.test/synthetic' } });
    await f.event('call.conversation.ended', { messages: [{ role: 'caller', content: 'Synthetic content' }] });
    assert.ok(f.calls.every(call => !/record_start|transcription_start|ai_assistant_start|streaming_start/.test(call.action)));
    assert.equal(f.voice.call('synthetic-call').recording_url, null);
    assert.equal(f.voice.call('synthetic-call').transcript, '');
    assert.deepEqual(f.db.prepare('SELECT organisation_id,policy,reason FROM voice_consent_refusals').all(), [{
      organisation_id: 'synthetic-tenant', policy: 'OD-CONSENT-01',
      reason: 'reviewed_selected_language_consent_unavailable',
    }]);
  });
}

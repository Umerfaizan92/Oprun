
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  heuristicExtraction
} from '../src/comms/receptionist-intake.js';

const agentSpeech =
  'My name is Olivia Smith. Call 0491 570 006. ' +
  'My email is agent@example.com. Urgent. Send photos on WhatsApp.';

function assertNoAttribution(result) {
  assert.equal(result.caller_name, null);
  assert.equal(result.callback_number, null);
  assert.equal(result.email, null);
  assert.equal(result.urgency, 'normal');
  assert.equal(result.wants_links, false);
  assert.equal(result.need, null);
  assert.equal(result.summary, null);
}

test('AUD-07: correctly labelled caller speech is extracted', () => {
  const result = heuristicExtraction(
    'Receptionist: Welcome.\n' +
    'Caller: My name is Daniel Jones. ' +
    'Call 0491 570 001. My email is caller@example.com.'
  );

  assert.equal(result.caller_name, 'Daniel Jones');
  assert.equal(result.callback_number, '+61491570001');
  assert.equal(result.email, 'caller@example.com');
});

test('AUD-07: receptionist-only speech is not caller data', () => {
  assertNoAttribution(
    heuristicExtraction('Receptionist: ' + agentSpeech)
  );
});

test('AUD-07: unlabelled speech is not attributed', () => {
  assertNoAttribution(
    heuristicExtraction(agentSpeech)
  );
});

test('AUD-07: unknown speaker is not attributed', () => {
  assertNoAttribution(
    heuristicExtraction('Speaker 1: ' + agentSpeech)
  );
});

test('AUD-07: empty caller turn does not enable fallback', () => {
  assertNoAttribution(
    heuristicExtraction(
      'Caller:\nReceptionist: ' + agentSpeech
    )
  );
});

test('AUD-07: conflicting receptionist details are excluded', () => {
  const result = heuristicExtraction(
    'Receptionist: ' + agentSpeech + '\n' +
    'Caller: My name is Daniel Jones. ' +
    'Call 0491 570 001. My email is caller@example.com.'
  );

  assert.equal(result.caller_name, 'Daniel Jones');
  assert.equal(result.callback_number, '+61491570001');
  assert.equal(result.email, 'caller@example.com');
  assert.equal(result.urgency, 'normal');
  assert.equal(result.wants_links, false);
  assert.doesNotMatch(
    result.summary || '',
    /Olivia|agent@example\.com|WhatsApp/i
  );
});

test('AUD-07: empty transcript contains no caller details', () => {
  assertNoAttribution(heuristicExtraction(''));
});

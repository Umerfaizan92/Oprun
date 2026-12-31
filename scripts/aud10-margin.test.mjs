import test from 'node:test';
import assert from 'node:assert/strict';
import { marginCheck } from '../src/commercial-config.js';

test('AUD-10: missing cost evidence cannot establish margin', () => {
  const r = marginCheck(10000);
  assert.equal(r.verified, false);
  assert.equal(r.margin, null);
  assert.equal(r.meets_minimum, null);
});

test('AUD-10: unknown costs cannot become zero', () => {
  for (const cents of [null, undefined, '', NaN, Infinity, -1]) {
    const r = marginCheck(10000, [
      { name: 'Provider', cents, verified: true }
    ]);
    assert.equal(r.verified, false);
    assert.equal(r.attributable_cost_cents, null);
    assert.equal(r.meets_minimum, null);
  }
});

test('AUD-10: explicitly verified zero cost remains zero', () => {
  const r = marginCheck(10000, [
    { name: 'Provider', cents: 0, verified: true }
  ]);
  assert.equal(r.verified, true);
  assert.equal(r.attributable_cost_cents, 0);
  assert.equal(r.margin, 1);
  assert.equal(r.meets_minimum, true);
});

test('AUD-10: estimated costs cannot establish verified margin', () => {
  const r = marginCheck(10000, [
    { name: 'Provider', cents: 500, verified: false }
  ]);
  assert.equal(r.verified, false);
  assert.equal(r.margin, null);
  assert.equal(r.meets_minimum, null);
});

test('AUD-10: verified supplied costs respect the 90% threshold', () => {
  for (const [cents, expected] of [
    [999, true], [1000, true], [1001, false]
  ]) {
    const r = marginCheck(10000, [
      { name: 'Provider', cents, verified: true }
    ]);
    assert.equal(r.verified, true);
    assert.equal(r.meets_minimum, expected);
  }
});

test('AUD-10: invalid revenue cannot establish margin', () => {
  for (const revenue of [0, -1, null, undefined, NaN, Infinity]) {
    const r = marginCheck(revenue, [
      { name: 'Provider', cents: 0, verified: true }
    ]);
    assert.equal(r.verified, false);
    assert.equal(r.margin, null);
    assert.equal(r.meets_minimum, null);
  }
});

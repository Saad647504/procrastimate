import assert from 'node:assert/strict';
import test from 'node:test';
import * as timer from '../../src/js/timer.js';

const T = 1_800_000_000_000;

test('time left comes from the clock, however long nothing ran', () => {
  const s = timer.create('Report', 25, T);
  assert.equal(timer.secondsLeft(s, T), 1500);
  assert.equal(timer.secondsLeft(s, T + 600_000), 900);
  assert.equal(timer.progress(s, T + 750_000), 0.5);
  assert.equal(timer.isOver(s, T + 1_499_999), false);
  assert.equal(timer.isOver(s, T + 1_500_000), true);
  assert.equal(timer.secondsLeft(s, T + 9_999_999_999), 0);
});

test('pause stops it, resume goes on, reset starts again', () => {
  const s = timer.pause(timer.create('Report', 25, T), T + 60_000);
  assert.equal(timer.secondsLeft(s, T + 5_000_000), 1440);
  assert.equal(timer.isOver(s, T + 5_000_000), false);
  const on = timer.resume(s, T + 5_000_000);
  assert.equal(timer.secondsLeft(on, T + 5_060_000), 1380);
  const again = timer.reset(on);
  assert.equal(timer.isUntouched(again), true);
  assert.equal(timer.secondsLeft(again, T), 1500);
});

test('the clock text', () => {
  assert.equal(timer.clockText(1500), '25:00');
  assert.equal(timer.clockText(1499.2), '25:00');
  assert.equal(timer.clockText(59.5), '01:00');
  assert.equal(timer.clockText(10800), '180:00');
  assert.equal(timer.clockText(0), '00:00');
});

test('length limits', () => {
  assert.ok(timer.lengthError(0));
  assert.ok(timer.lengthError(181));
  assert.equal(timer.lengthError(1), '');
  assert.equal(timer.lengthError(180), '');
});

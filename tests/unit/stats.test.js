// Run with: TZ=America/Toronto node --test tests/unit/
import assert from 'node:assert/strict';
import test from 'node:test';
import * as stats from '../../src/js/stats.js';

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const day = (min, n = 1) => ({ min, n });
const fresh = () => ({ days: {}, longest: 0, grit: 0, goals: [], goalsDone: 0, saved: [] });

test('a day is the local day, also at 8:30 pm', () => {
  assert.equal(stats.dayKey(at(2026, 12, 24, 20, 30)), '2026-12-24');
  assert.equal(stats.dayKey(at(2026, 12, 24, 23, 59)), '2026-12-24');
  assert.equal(stats.dateOf('2026-12-24').getDate(), 24);
});

test('the streak survives the evening, midnight and an empty today', () => {
  const days = { '2026-12-22': day(25), '2026-12-23': day(25) };
  assert.equal(stats.streak(days, at(2026, 12, 23, 20, 30)), 2);
  assert.equal(stats.streak(days, at(2026, 12, 24, 0, 1)), 2);
  assert.equal(stats.streak(days, at(2026, 12, 24, 23, 59)), 2);
  assert.equal(stats.streak(days, at(2026, 12, 25, 0, 1)), 0);
  assert.equal(stats.streak({}, at(2026, 12, 25)), 0);
});

test('the streak crosses New Year and both clock changes', () => {
  const run = (from, count) => {
    const days = {};
    for (let i = 0; i < count; i++) days[stats.dayKey(stats.daysAgo(from, i))] = day(25);
    return days;
  };
  for (const now of [at(2027, 1, 3), at(2026, 3, 10, 0, 30), at(2026, 11, 3, 23, 30)]) {
    const days = run(now, 7);
    assert.equal(Object.keys(days).length, 7);
    assert.equal(stats.streak(days, now), 7);
  }
});

test('the week starts on Monday', () => {
  assert.equal(stats.weekKey(at(2026, 12, 24)), '2026-12-21');
  assert.equal(stats.weekKey(at(2026, 12, 27, 23, 59)), '2026-12-21');
  assert.equal(stats.weekKey(at(2026, 12, 28, 0, 1)), '2026-12-28');
  const days = { '2026-12-20': day(90), '2026-12-21': day(25), '2026-12-24': day(50, 2) };
  assert.deepEqual(stats.week(days, at(2026, 12, 24)), [25, 0, 0, 50, 0, 0, 0]);
  assert.equal(stats.weekSessions(days, at(2026, 12, 24)), 3);
});

test('best day, month and average', () => {
  const days = { '2026-11-30': day(60), '2026-12-01': day(90, 2), '2026-12-24': day(30) };
  const t = stats.totals(days, at(2026, 12, 24, 21));
  assert.deepEqual(t, { min: 180, n: 4, average: 45, best: '2026-12-01', month: 120 });
  assert.equal(stats.totals({}, at(2026, 12, 24)).best, null);
});

test('one 25 minute session counts as exactly 25, on the day it ended', () => {
  const d = fresh();
  stats.addSession(d, 25, at(2026, 12, 24, 0, 5));
  assert.deepEqual(d.days, { '2026-12-24': { min: 25, n: 1 } });
  assert.equal(d.longest, 25);
  assert.equal(d.grit, 50);
  stats.addSession(d, 10, at(2026, 12, 24, 9));
  assert.deepEqual(d.days, { '2026-12-24': { min: 35, n: 2 } });
  assert.equal(d.longest, 25);
});

test('achievements', () => {
  const d = { ...fresh(), goalsDone: 2, days: { '2026-12-24': day(130, 3), '2026-12-10': day(500) } };
  assert.deepEqual(stats.achievements(d, at(2026, 12, 24)), {
    activeDays: 1,
    hours: 2,
    goals: 2,
    sessions: 4,
  });
});

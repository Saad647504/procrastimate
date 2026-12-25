import assert from 'node:assert/strict';
import test from 'node:test';
import { addWaiting, apply, fresh, fromOld, newest } from '../../src/js/record.js';

const NOW = new Date(2026, 11, 25, 12);
const NAMES = ['Jocko Willink', 'David Goggins'];
const session = (seq, min = 25, day = '2026-12-24') => ({ seq, type: 'session', min, day });

// what the old app left behind: two sessions of 25 minutes, counted twice in totalFocusTime
const OLD = {
  totalFocusTime: 220,
  totalXp: 137,
  longestSession: 60,
  completedGoals: 4,
  dailyActivity: {
    '2026-09-01': { focusMinutes: 50, sessions: 2, tasksCompleted: 3 },
    '2026-09-02': { focusMinutes: 0, sessions: 0, tasksCompleted: 1 },
    '2026-09-03': { focusMinutes: 60, sessions: 1 },
    nonsense: { focusMinutes: 10, sessions: 1 },
  },
  weeklyGoals: [{ text: 'Run', done: true }, { text: 'Read', done: false }, { text: ' ' }],
  savedQuotesList: [
    { text: 'Get after it.', speaker: 'Jocko Willink' },
    { text: 'Gone.', speaker: 'Somebody Removed' },
    { text: 'Get after it.', speaker: 'Jocko Willink' },
  ],
};

test('old data: days are used, the doubled total is not', () => {
  const before = structuredClone(OLD);
  const d = fromOld(OLD, NAMES, NOW);
  assert.deepEqual(d.days, { '2026-09-01': { min: 50, n: 2 }, '2026-09-03': { min: 60, n: 1 } });
  assert.equal(d.longest, 60);
  assert.equal(d.grit, 137);
  assert.equal(d.goalsDone, 4);
  assert.deepEqual(
    d.goals.map((g) => [g.t, g.ok]),
    [
      ['Run', true],
      ['Read', false],
    ],
  );
  assert.deepEqual(d.saved, [{ q: 'Get after it.', by: 'Jocko Willink' }]);
  assert.deepEqual(OLD, before);
});

test('old data that is empty or broken gives an empty record', () => {
  for (const stats of [undefined, null, {}, { dailyActivity: null, weeklyGoals: 3, totalXp: 'x' }])
    assert.deepEqual(fromOld(stats, NAMES, NOW), fresh());
});

test('the account and the device hold copies of the same old data: nothing is doubled', () => {
  const a = fromOld(OLD, NAMES, NOW);
  assert.deepEqual(newest(a, structuredClone(a)), a);
  const ahead = structuredClone(a);
  ahead.days['2026-09-04'] = { min: 25, n: 1 };
  ahead.grit = 187;
  assert.deepEqual(newest(a, ahead).days, ahead.days);
  assert.equal(newest(a, ahead).grit, 187);
});

test('a change that is sent twice counts once', () => {
  const list = [session(10), session(11, 45)];
  const once = addWaiting(fresh(), list, 'laptop');
  assert.deepEqual(once.days, { '2026-12-24': { min: 70, n: 2 } });
  assert.deepEqual(addWaiting(once, list, 'laptop'), once);
  assert.equal(addWaiting(once, [...list, session(12)], 'laptop').days['2026-12-24'].n, 3);
});

test('two devices add up, in any order', () => {
  const a = addWaiting(addWaiting(fresh(), [session(10)], 'laptop'), [session(5)], 'phone');
  const b = addWaiting(addWaiting(fresh(), [session(5)], 'phone'), [session(10)], 'laptop');
  assert.deepEqual(a, b);
  assert.deepEqual(a.days, { '2026-12-24': { min: 50, n: 2 } });
  assert.equal(a.grit, 100);
});

test('the list of devices stays short and forgets the oldest', () => {
  let d = fresh();
  for (let i = 1; i <= 130; i++) d = addWaiting(d, [session(i)], `d${i}`);
  assert.equal(Object.keys(d.devices).length, 100);
  assert.ok(d.devices.d130 && !d.devices.d1);
  assert.equal(d.days['2026-12-24'].n, 130);
});

test('goals and quotes count once, also when two devices do the same', () => {
  const d = fresh();
  const goal = { id: 'g1', t: 'Run', ok: false, week: '2026-12-14' };
  const done = { type: 'goalSet', id: 'g1', ok: true, week: '2026-12-21' };
  [{ type: 'goalAdd', goal }, { type: 'goalAdd', goal }, done, done].forEach((c) => apply(d, c));
  assert.deepEqual([d.goals.length, d.goalsDone, d.grit, d.goals[0].week], [1, 1, 50, '2026-12-21']);
  const quote = { type: 'quoteAdd', q: 'Q', by: 'B' };
  [quote, quote].forEach((c) => apply(d, c));
  assert.deepEqual([d.saved.length, d.grit], [1, 53]);
  apply(d, { type: 'goalSet', id: 'gone', ok: true, week: '2026-12-21' });
  assert.equal(d.goalsDone, 1);
  apply(d, { type: 'reset' });
  assert.deepEqual(d, fresh());
});

test('guest work goes into the account', () => {
  const guest = apply(fresh(), session(0, 30));
  const d = apply(apply(fresh(), session(0)), { type: 'join', data: guest });
  assert.deepEqual([d.days['2026-12-24'], d.longest, d.grit], [{ min: 55, n: 2 }, 30, 110]);
});

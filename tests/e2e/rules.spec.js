// firestore.rules in the emulator: your own document, in the right shape, and nothing else.
import { DOCUMENTS, account, expect, readDocument, test, toFields } from './help.js';

const STATS = { totalFocusTime: 50, totalXp: 5 };
const GOOD = {
  ...{ v: 2, days: { '2026-12-24': { min: 25, n: 1 } }, longest: 25, grit: 50 },
  ...{ goals: [], goalsDone: 0, saved: [], devices: { laptop: 1 } },
};
const ask = async (method, path, token, content, fields) => {
  const mask = fields ? `?${fields.map((f) => `updateMask.fieldPaths=${f}`).join('&')}` : '';
  const answer = await fetch(`${DOCUMENTS}${path}${mask}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: content && JSON.stringify({ fields: toFields(content) }),
  });
  return answer.status;
};

test('people only reach their own document', async () => {
  const [me, other] = [await account(STATS), await account(STATS)];
  expect(await ask('GET', `users/${me.uid}`, me.token)).toBe(200);
  expect(await ask('GET', `users/${other.uid}`, me.token)).toBe(403);
  expect(await ask('GET', `users/${me.uid}`)).toBe(403);
  expect(await ask('GET', 'users', me.token)).toBe(403);
  expect(await ask('GET', 'other/x', me.token)).toBe(403);
  expect(await ask('PATCH', `users/${other.uid}`, me.token, { data: GOOD }, ['data'])).toBe(403);
  expect(await ask('PATCH', `users/${me.uid}`, null, { data: GOOD }, ['data'])).toBe(403);
});

test('only a record in the right shape is saved', async () => {
  const me = await account(STATS);
  const save = (data) => ask('PATCH', `users/${me.uid}`, me.token, { data }, ['data']);
  expect(await save(GOOD)).toBe(200);
  for (const wrong of [
    { ...GOOD, grit: 'a lot' },
    { ...GOOD, goalsDone: -1 },
    { ...GOOD, admin: true },
    { ...GOOD, goals: Array(501).fill('x') },
    { v: 2 },
  ])
    expect(await save(wrong)).toBe(403);
});

test('the first version still works, and nothing can be deleted', async () => {
  const me = await account();
  const path = `users/${me.uid}`;
  const signUp = { name: 'Test', email: me.email, stats: STATS };
  expect(await ask('PATCH', path, me.token, signUp)).toBe(200);
  expect(await ask('PATCH', path, me.token, { stats: { ...STATS, totalXp: 9 } }, ['stats'])).toBe(200);
  expect(await ask('PATCH', path, me.token, { data: GOOD }, ['data'])).toBe(200);
  expect(await ask('PATCH', path, me.token, {}, ['stats'])).toBe(403);
  expect(await ask('PATCH', path, me.token, {}, ['data'])).toBe(403);
  expect(await ask('DELETE', path, me.token)).toBe(403);
  expect((await readDocument(me.uid)).stats.totalXp).toBe(9);
});

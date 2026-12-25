// Accounts, against Firebase's emulator: moving old data once, and two people in one browser.
import * as h from './help.js';
import {
  accountTotal,
  allSent,
  at,
  expect,
  finishOne,
  guest,
  saved,
  signIn,
  signOut,
  signUp,
  tab,
  test,
  uidOf,
} from './help.js';

// What the first version saved: 110 minutes, which it had counted as 220.
const OLD = {
  focusStreak: 3,
  totalFocusTime: 220,
  totalXp: 137,
  longestSession: 60,
  completedGoals: 1,
  dailyActivity: {
    '2026-09-01': { focusMinutes: 50, sessions: 2, tasksCompleted: 3 },
    '2026-09-02': { focusMinutes: 60, sessions: 1, tasksCompleted: 0 },
  },
  weeklyGoals: [{ text: 'Run', done: false }],
  savedQuotesList: [
    { text: 'Get after it.', speaker: 'Jocko Willink' },
    { text: 'Not in the app any more.', speaker: 'Somebody Else' },
  ],
};
const enter = async (p, email) => {
  await signIn(p, email);
  await expect(p.locator('#door')).toBeHidden();
};

test('an old account moves over once, and its old data stays', async ({ device }) => {
  const { email, uid } = await h.account(OLD);
  const p = await (await device()).page();
  await enter(p, email);
  const { data, stats } = await h.readDocument(uid);
  expect(h.total(data)).toBe('110/3');
  expect([data.grit, data.longest, data.goalsDone, data.goals.length]).toEqual([137, 60, 1, 1]);
  expect(data.saved).toEqual([{ q: 'Get after it.', by: 'Jocko Willink' }]);
  expect(stats).toEqual(OLD);
  await p.reload();
  await at(p, 'focus');
  const q = await (await device()).page();
  await enter(q, email);
  await allSent(q);
  expect((await h.readDocument(uid)).data).toEqual(data);
});

test('two devices that move the same old account at the same moment', async ({ device }) => {
  const { email, uid } = await h.account(OLD);
  // The slower one is refused once (a 400) and tries again: that is how it stays exact.
  const pages = await Promise.all([1, 2].map(async () => (await device({ offlineOk: true })).page()));
  await Promise.all(pages.map((p) => enter(p, email)));
  await Promise.all(pages.map(allSent));
  expect(await accountTotal(uid)).toBe('110/3');
});

test('someone still signed in from the first version keeps newer data of this device', async ({ device }) => {
  const { email, uid } = await h.account(OLD);
  const p = await (await device()).page();
  await enter(p, email);
  await h.writeDocument(uid, { name: 'Test', email, stats: OLD });
  const newer = structuredClone(OLD);
  newer.dailyActivity['2026-09-03'] = { focusMinutes: 25, sessions: 1 };
  await p.evaluate((stats) => {
    for (const key of Object.keys(localStorage)) if (/^pm:(person|cloud|todo)/.test(key)) localStorage.removeItem(key);
    localStorage.setItem('procrastimateStats', stats);
  }, JSON.stringify(newer));
  await p.reload();
  await at(p, 'focus');
  await allSent(p);
  expect(await accountTotal(uid)).toBe('135/4');
});

test('nothing of the first person is left for the second', async ({ device }) => {
  test.slow(); // the longest one: five sign-ins and sign-outs in two tabs
  const { page } = await device();
  const p = await page();
  const first = h.newEmail();
  await signUp(p, first, 'First Person');
  await expect(p.locator('#figs')).toContainText('0 grit');
  await finishOne(p, 'SECRET task');
  await tab(p, 'stats');
  await p.fill('#g-i', 'SECRET goal');
  await p.keyboard.press('Enter');
  await tab(p, 'focus');
  await p.fill('#task', 'SECRET draft');
  await allSent(p);
  const uid = await uidOf(p);
  const other = await page();
  await at(other, 'focus');
  await signOut(p);
  await at(other, 'door');
  const traces = (q) =>
    q.evaluate(
      (words) => {
        const typed = [...document.querySelectorAll('input')].map((i) => i.value);
        const all = JSON.stringify(localStorage) + document.body.textContent + typed.join();
        return words.filter((w) => all.includes(w));
      },
      ['SECRET', 'First Person', first, uid],
    );
  expect(await traces(p)).toEqual([]);
  expect(await traces(other)).toEqual([]);
  await signUp(p, h.newEmail(), 'Second');
  await expect(p.locator('#figs')).toHaveText('0 day streak0 tasks this week0 grit');
  await tab(p, 'stats');
  expect(await traces(p)).toEqual([]);
  await signOut(p);
  await enter(p, first);
  await allSent(p);
  await tab(p, 'stats');
  await expect(p.locator('#goals li')).toContainText('SECRET goal');
  expect(await accountTotal(uid)).toBe('25/1');
});

test('guest work goes into a new account once, the sample never', async ({ device }) => {
  const p = await (await device()).page();
  const toDoor = async () => {
    await p.click('#set');
    await p.click('#o-out');
  };
  await guest(p);
  await toDoor();
  await signUp(p, h.newEmail());
  await allSent(p);
  expect(await accountTotal(await uidOf(p))).toBe('0/0');
  await signOut(p);
  await p.click('#look');
  await at(p, 'focus');
  await finishOne(p);
  await toDoor();
  await signUp(p, h.newEmail());
  await allSent(p);
  expect(await accountTotal(await uidOf(p))).toBe('25/1');
  await signOut(p);
  await signUp(p, h.newEmail());
  await allSent(p);
  expect(await accountTotal(await uidOf(p))).toBe('0/0');
});

for (const [answer, button, result] of [
  ['add', '#d-y', '135/4'],
  ['leave out', '#d-n', '110/3'],
])
  test(`signing in to an existing account asks about guest work: ${answer}`, async ({ device }) => {
    const { email, uid } = await h.account(OLD);
    const p = await (await device()).page();
    await guest(p);
    await finishOne(p);
    await p.click('#set');
    await p.click('#o-out');
    await signIn(p, email);
    await expect(p.locator('#d-t')).toHaveText('Bring your guest progress?');
    await p.click(button);
    await at(p, 'focus');
    await allSent(p);
    expect(await accountTotal(uid)).toBe(result);
    expect(await saved(p, 'pm:data:guest')).toBeNull();
  });

test('clear messages when signing in goes wrong', async ({ device }) => {
  const { email } = await h.account(OLD);
  const { page, context } = await device({ offlineOk: true });
  const p = await page();
  const message = p.locator('#a-e');
  await context.setOffline(true);
  await signIn(p, email);
  await expect(message).toContainText('You’re offline');
  await context.setOffline(false);
  await signIn(p, email, 'wrong-one');
  await expect(message).toHaveText('That email and password don’t match.');
  await p.click('#a-s');
  await p.fill('#i-name', 'Test');
  await signIn(p, email, '123');
  await expect(message).toHaveText('Your password needs at least 6 characters.');
  await signIn(p, email);
  await expect(message).toHaveText('That email already has an account. Sign in instead.');
  await context.route('**/accounts:signUp**', (route) =>
    route.fulfill({ status: 400, json: { error: { code: 400, message: 'TOO_MANY_ATTEMPTS_TRY_LATER' } } }),
  );
  await signIn(p, email);
  await expect(message).toHaveText('Too many tries. Wait a few minutes.');
});

test('a new password asks for the current one when Firebase wants that', async ({ device }) => {
  const { email } = await h.account(OLD);
  const { page, context } = await device({ offlineOk: true });
  const p = await page();
  await enter(p, email);
  let tooOld = true;
  await context.route('**/accounts:update**', (route) =>
    tooOld
      ? route.fulfill({ status: 400, json: { error: { code: 400, message: 'CREDENTIAL_TOO_OLD_LOGIN_AGAIN' } } })
      : route.continue(),
  );
  await p.click('#set');
  await p.click('#o-pw');
  await expect(p.locator('#cp')).toBeHidden();
  await p.fill('#np', 'new-secret');
  await p.click('#d-y');
  await p.fill('#cp', 'wrong-one');
  await p.click('#d-y');
  await expect(p.locator('#d-e')).toHaveText('That’s not your current password.');
  tooOld = false;
  await p.fill('#cp', h.PASSWORD);
  await p.click('#d-y');
  await expect(p.locator('#toast')).toHaveText('Password changed.');
  await signOut(p);
  await signIn(p, email, 'new-secret');
  await at(p, 'focus');
});

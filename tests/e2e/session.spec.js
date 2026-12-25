// The timer: it goes by the clock, survives a refresh, and every session counts once.
import { at, endIn, expect, guest, saved, tab, test } from './help.js';

test.beforeEach(async ({ device }, info) => {
  info.d = await device();
  info.p = await info.d.page();
  await guest(info.p);
});
const minutes = (record) => Object.values(record.days).map((d) => [d.min, d.n]);

test('a guest from task to finished session, in place of the sample', async ({}, info) => {
  const { p } = info;
  await p.click('#go');
  await expect(p.locator('#err')).toHaveText('Type what you’re avoiding first.');
  await p.fill('#task', '<b>My report</b>');
  await p.click('#go');
  await at(p, 'session');
  await expect(p.locator('#what')).toHaveText('<b>My report</b>');
  expect(Object.keys(await saved(p, 'pm:session'))).toEqual(['id', 'task', 'min', 'left', 'end']);
  await endIn(p, 300);
  await at(p, 'focus');
  await expect(p.locator('#h')).toHaveText('That’s how it’s done.');
  const record = await saved(p, 'pm:data:guest');
  expect(minutes(record)).toEqual([[25, 1]]);
  expect([record.grit, record.longest, record.goals.length]).toEqual([50, 25, 0]);
  await expect(p.locator('#figs')).toHaveText('1 day streak1 tasks this week50 grit');
});

test('Back keeps it running, a refresh too, and there is never a second one', async ({}, info) => {
  const { p } = info;
  await p.click('#quick');
  const { id } = await saved(p, 'pm:session');
  await p.click('#back');
  for (const name of ['motivation', 'stats', 'coach', 'focus']) {
    await tab(p, name);
    await expect(p.locator('#mini')).toContainText('Back to it');
    await expect(p.locator('#quick')).toBeHidden();
  }
  await p.click('#go');
  await at(p, 'session');
  await p.reload();
  await at(p, 'session');
  expect((await saved(p, 'pm:session')).id).toBe(id);
});

test('pause stands still, also over a refresh, and reset starts again', async ({}, info) => {
  const { p } = info;
  await p.click('#quick');
  await p.waitForTimeout(1200);
  await p.click('#pause');
  const time = await p.textContent('#time');
  await p.waitForTimeout(1300);
  await expect(p.locator('#time')).toHaveText(time);
  await p.reload();
  await at(p, 'session');
  await expect(p.locator('#time')).toHaveText(time);
  await p.click('#pause');
  await p.click('#reset');
  await expect(p.locator('#time')).toHaveText('25:00');
  await p.click('#back');
  expect(await saved(p, 'pm:session')).toBeNull();
});

test('a session that ends in two open tabs counts once', async ({}, info) => {
  const { p, d } = info;
  await p.click('#quick');
  const q = await d.page();
  await at(q, 'session');
  await endIn(p, 600);
  await Promise.all([at(p, 'focus'), at(q, 'focus')]);
  await p.waitForTimeout(500);
  expect(minutes(await saved(p, 'pm:data:guest'))).toEqual([[25, 1]]);
});

test('a session that ended while the app was closed counts once', async ({}, info) => {
  const { p, d } = info;
  await p.click('#quick');
  await at(p, 'session');
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pm:session'));
    localStorage.setItem('pm:session', JSON.stringify({ ...s, end: Date.now() - 1000 }));
  });
  await p.close();
  const q = await d.page();
  await expect(q.locator('#figs')).toContainText('50 grit');
  await q.reload();
  await at(q, 'focus');
  await q.waitForTimeout(500);
  expect(minutes(await saved(q, 'pm:data:guest'))).toEqual([[25, 1]]);
});

test('your own time: 0 and 181 minutes are refused, 180 is fine', async ({}, info) => {
  const { p } = info;
  await p.click('#len button:last-child');
  const set = async (h, m) => {
    await p.fill('#ch', h);
    await p.fill('#cm', m);
    await p.click('#d-y');
  };
  await set('0', '0');
  await expect(p.locator('#d-e')).toHaveText('Pick at least 1 minute.');
  await set('3', '1');
  await expect(p.locator('#d-e')).toHaveText('The longest session is 3 hours.');
  await set('3', '0');
  await expect(p.locator('#len [aria-pressed=true] b')).toHaveText('180');
});

test('half past eight in the evening in Toronto is still today', async ({ device, site }) => {
  const { context } = await device({ timezoneId: 'America/Toronto' });
  const p = await context.newPage();
  await p.clock.install({ time: new Date('2026-12-25T01:30:00Z') });
  await context.addInitScript(() => {
    localStorage.setItem('pm:person', '{"guest":true}');
    localStorage.setItem('pm:settings', '{"opening":"2026-12-24","tour":true}');
    const days = { '2026-12-23': { min: 25, n: 1 }, '2026-12-24': { min: 60, n: 1 } };
    localStorage.setItem('pm:data:guest', JSON.stringify({ v: 2, days, longest: 60, grit: 0 }));
  });
  await p.goto(site.url);
  await p.clock.runFor(1500);
  await expect(p.locator('#figs')).toContainText('2 day streak');
  await tab(p, 'stats');
  await expect(p.locator('#recs')).toContainText('Best dayThu, Dec 24');
});

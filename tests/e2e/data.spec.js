// Goals, quotes, settings, sound, notifications, export and reset.
import { readFileSync } from 'node:fs';
import { at, endIn, expect, guest, saved, tab, test } from './help.js';

const record = (p) => saved(p, 'pm:data:guest');

test('the sample is labelled, and clearing it keeps your own goals', async ({ device }) => {
  const p = await (await device()).page();
  await guest(p);
  await tab(p, 'stats');
  await expect(p.locator('#sample')).toContainText('Sample data');
  await p.fill('#g-i', '<b>mine</b>');
  await p.keyboard.press('Enter');
  await expect(p.locator('#goals li').last()).toContainText('<b>mine</b>');
  await p.locator('#goals .ck').last().click();
  await p.click('#unsample');
  await expect(p.locator('#sample')).toBeHidden();
  const { goals, grit, goalsDone, days } = await record(p);
  expect([goals.length, grit, goalsDone, days]).toEqual([1, 50, 1, {}]);
  await p.click('#goals .rm');
  await expect(p.locator('#goals li')).toHaveCount(0);
});

test('older goals stay while they are open', async ({ device }) => {
  const { page, context } = await device();
  await context.addInitScript(() => {
    localStorage.setItem('pm:person', '{"guest":true}');
    const goals = [
      { id: 'a', t: 'old and open', ok: false, week: '2026-01-05' },
      { id: 'b', t: 'old and done', ok: true, week: '2026-01-05' },
    ];
    localStorage.setItem('pm:data:guest', JSON.stringify({ v: 2, goals }));
  });
  const p = await page();
  await tab(p, 'stats');
  await expect(p.locator('#goals li')).toHaveText(['old and openRemove']);
});

test('a quote is saved once, gives 3 grit, and can be removed', async ({ device }) => {
  const p = await (await device()).page();
  await guest(p);
  await tab(p, 'motivation');
  const before = await p.textContent('#q');
  await p.click('#q-s');
  await p.click('#q-s');
  await expect(p.locator('#toast')).toHaveText('Already in your saved quotes.');
  expect((await record(p)).grit).toBe(1483);
  await p.click('#q-n');
  await expect(p.locator('#q')).not.toHaveText(before);
  await tab(p, 'stats');
  await expect(p.locator('#saved li')).toHaveCount(2);
  await p.locator('#saved .rm').first().click();
  await expect(p.locator('#saved li')).toHaveCount(1);
});

test('sound, mute and rain are remembered, and nothing plays before a click', async ({ device }) => {
  const { page } = await device({
    setup: () => {
      window.players = 0;
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor() {
          super();
          window.players++;
        }
      };
    },
  });
  const p = await page();
  await guest(p);
  await p.click('#set');
  await p.click('#o-snd');
  await p.click('#s-x');
  await tab(p, 'motivation');
  await p.click('#q-m');
  await p.click('#quick');
  await p.click('#snd [data-s=rain]');
  await p.reload();
  await at(p, 'session');
  await expect(p.locator('#snd [data-s=rain]')).toHaveAttribute('aria-pressed', 'true');
  expect(await p.evaluate(() => window.players)).toBe(0);
  await p.click('#back');
  expect(await p.evaluate(() => window.players)).toBe(1);
  await tab(p, 'motivation');
  await expect(p.locator('#q-m')).toHaveText('Unmute');
  await p.click('#set');
  await expect(p.locator('#o-snd')).not.toBeChecked();
});

test('notifications: off at first, one from a hidden tab, and a refusal is explained', async ({ device }) => {
  const { page } = await device({
    setup: () => {
      window.shown = [];
      window.Notification = class {
        static permission = 'granted';
        static requestPermission = async () => window.Notification.permission;
        constructor(title) {
          window.shown.push(title);
        }
      };
    },
  });
  const p = await page();
  await guest(p);
  await p.click('#set');
  await expect(p.locator('#o-not')).not.toBeChecked();
  await p.click('#o-not');
  await expect(p.locator('#o-not')).toBeChecked();
  await p.click('#s-x');
  await p.click('#quick');
  await p.evaluate(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }));
  await endIn(p, 200);
  await at(p, 'focus');
  await p.waitForTimeout(300);
  expect(await p.evaluate(() => window.shown)).toEqual(['Session done.']);
  await p.evaluate(() => {
    delete document.hidden;
    window.Notification.permission = 'denied';
  });
  await p.click('#set');
  await expect(p.locator('#o-not')).not.toBeChecked();
  await p.click('#o-not');
  await expect(p.locator('#toast')).toContainText('blocking notifications');
  expect((await saved(p, 'pm:settings')).notify).toBe(false);
});

test('export is the real data, and reset clears everything', async ({ device }) => {
  const p = await (await device()).page();
  await guest(p);
  await p.click('#quick');
  await endIn(p, 200);
  await at(p, 'focus');
  await p.click('#set');
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#o-exp')]);
  expect(file.suggestedFilename()).toMatch(/^procrastimate-\d{4}-\d\d-\d\d\.json$/);
  expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toEqual(await record(p));
  await p.click('#set');
  await p.click('#o-res');
  await p.click('#d-n');
  expect((await record(p)).grit).toBe(50);
  await p.click('#set');
  await p.click('#o-res');
  await p.click('#d-y');
  await expect(p.locator('#figs')).toContainText('0 day streak');
  expect(await record(p)).toEqual({ v: 2, days: {}, longest: 0, grit: 0, goals: [], goalsDone: 0, saved: [] });
});

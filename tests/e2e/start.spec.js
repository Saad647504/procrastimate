// The opening, the login screen, the slides, and the app without a mouse, without movement or on a small screen.
import { at, expect, guest, saved, settled, tab, test } from './help.js';

test('the opening plays once a day, and the brain is drawn', async ({ device }) => {
  test.slow();
  const { page } = await device({ opening: true, brain: true, viewport: { width: 480, height: 320 } });
  const p = await page();
  await expect(p.locator('#gl')).toHaveClass(/on/);
  await expect(p.locator('#word span')).toHaveCount(13);
  await at(p, 'door');
  await expect(p.locator('#intro')).toHaveCount(0);
  await p.reload();
  await at(p, 'door');
  await expect(p.locator('#word span')).toHaveCount(0);
});

for (const [name, skip] of [
  ['a click', (p) => p.mouse.click(200, 200)],
  ['a key', (p) => p.keyboard.press('a')],
])
  test(`${name} skips the opening`, async ({ device }) => {
    test.slow();
    const { page } = await device({ opening: true, brain: true, viewport: { width: 480, height: 320 } });
    const p = await page();
    await at(p, 'intro');
    await skip(p);
    await at(p, 'door');
  });

test('reduced motion goes straight on, and nothing moves', async ({ device }) => {
  const { page } = await device({ opening: true, reducedMotion: 'reduce' });
  const p = await page();
  await at(p, 'door');
  await guest(p);
  for (const name of ['motivation', 'stats', 'coach', 'focus']) {
    await tab(p, name);
    const moving = await p.evaluate(
      () => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).length,
    );
    expect(moving, name).toBe(0);
  }
});

test('Welcome the first time, Welcome back after that', async ({ device }) => {
  const { page } = await device();
  const p = await page();
  await expect(p.locator('#a-t')).toHaveText('Welcome.');
  await p.click('#a-s');
  await expect(p.locator('#a-t')).toHaveText('Let’s get to work.');
  await guest(p);
  await p.click('#set');
  await expect(p.locator('#sd')).toContainText('ProcrastiMate 2.0');
  await p.click('#o-out');
  await expect(p.locator('#a-t')).toHaveText('Welcome back.');
});

test('four slides, once, and guests land on Focus after that', async ({ device }) => {
  const { page, asked } = await device();
  const p = await page();
  await p.click('#look');
  await at(p, 'tour');
  for (const title of ['Lock in.', 'Get moving.', 'See it add up.', 'Talk it out.']) {
    await expect(p.locator('#t-t')).toHaveText(title);
    await p.click('#t-n');
  }
  await at(p, 'focus');
  await p.reload();
  await at(p, 'focus');
  expect(asked, 'guests need no Firebase').toEqual([]);
});

// Safari on a Mac only goes to buttons with Option + Tab, unless its settings say otherwise.
// Forwards and then backwards, because Firefox without a window has nothing to go to after the last button.
const keys = (browserName) => {
  const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  return [tab, `Shift+${tab}`];
};
test('from login to a paused session with only the keyboard', async ({ device, browserName }) => {
  const BOTH_WAYS = keys(browserName);
  const { page } = await device();
  const p = await page();
  const to = async (selector) => {
    await settled(p);
    for (const key of BOTH_WAYS)
      for (let i = 0; i < 40; i++) {
        if (await p.evaluate((s) => document.activeElement?.matches(s), selector)) return;
        await p.keyboard.press(key);
      }
    throw Error(`Tab never reaches ${selector}`);
  };
  const press = async (selector) => {
    await to(selector);
    await p.keyboard.press('Enter');
  };
  await press('#look');
  await press('#t-x');
  await at(p, 'focus');
  for (const name of ['motivation', 'stats', 'coach', 'focus']) {
    await press(`nav [data-go=${name}]`);
    await at(p, name);
  }
  await press('#set');
  await expect(p.locator('#sd')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('#sd')).toBeHidden();
  await to('#task');
  await p.keyboard.type('Write the report');
  await p.keyboard.press('Enter');
  await at(p, 'session');
  expect((await saved(p, 'pm:session')).end).toBeGreaterThan(0);
  await p.keyboard.press('Space');
  await expect(p.locator('#pause')).toHaveText('Resume');
  await p.keyboard.press('Escape');
  await at(p, 'focus');
});

test('Tab reaches every button and field on every screen, and shows where it is', async ({ device, browserName }) => {
  const BOTH_WAYS = keys(browserName);
  const { page } = await device();
  const p = await page();
  const check = async (name) => {
    await settled(p);
    const count = await p.evaluate(() => {
      document.querySelectorAll('[data-t]').forEach((e) => delete e.dataset.t);
      document.activeElement?.blur();
      const modal = document.querySelector('dialog[open]');
      const all = [...(modal || document).querySelectorAll('button, input, textarea, select, a[href]')];
      const usable = all.filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.disabled);
      usable.forEach((e) => (e.dataset.t = 'missed'));
      return usable.length;
    });
    expect(count, name).toBeGreaterThan(0);
    for (let i = 0; i < 2 * (count + 8); i++) {
      await p.keyboard.press(BOTH_WAYS[+(i >= count + 8)]);
      await p.evaluate(() => {
        const e = document.activeElement;
        if (!e?.dataset.t) return;
        const looks = [e, e.parentElement, e.nextElementSibling].filter(Boolean).map((x) => getComputedStyle(x));
        const visible = looks.some(
          (s) => (s.outlineStyle !== 'none' && s.outlineWidth !== '0px') || s.boxShadow !== 'none',
        );
        e.dataset.t = visible || e.matches('input') ? 'ok' : 'no sign of focus';
      });
    }
    const wrong = await p.$$eval('[data-t]', (all) =>
      all.filter((e) => e.dataset.t !== 'ok').map((e) => `${e.id || e.textContent.trim()}: ${e.dataset.t}`),
    );
    expect(wrong, name).toEqual([]);
  };
  await check('login');
  await guest(p);
  for (const name of ['focus', 'motivation', 'stats', 'coach']) {
    await tab(p, name);
    await check(name);
  }
  await p.click('#set');
  await check('settings');
  await p.click('#s-x');
  await p.click('#quick');
  await at(p, 'session');
  await check('session');
});

test('nothing scrolls sideways at 360 pixels', async ({ device }) => {
  const { page } = await device({ viewport: { width: 360, height: 640 } });
  const p = await page();
  const fits = async (name) => {
    // tries to scroll everything on screen to the side
    const wide = await p.evaluate(() =>
      [document.scrollingElement, ...document.querySelectorAll('main > section:not([hidden]), dialog[open]')]
        .filter((e) => {
          e.scrollLeft = 50;
          const moved = e.scrollLeft;
          e.scrollLeft = 0;
          return moved > 0 && getComputedStyle(e).overflowX !== 'hidden';
        })
        .map((e) => e.id || e.tagName),
    );
    expect(wide, name).toEqual([]);
  };
  await fits('login');
  await p.click('#a-s');
  await fits('sign up');
  await p.click('#look');
  for (let i = 0; i < 4; i++) {
    await fits(`slide ${i + 1}`);
    await p.click('#t-n');
  }
  for (const name of ['focus', 'motivation', 'stats', 'coach']) {
    await tab(p, name);
    await fits(name);
  }
  await p.click('#set');
  await fits('settings');
  await p.click('#s-x');
  await p.click('#quick');
  await at(p, 'session');
  await fits('session');
});

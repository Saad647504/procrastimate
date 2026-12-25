// The performances: every word on screen, and Start only when the last words are up.
import { at, expect, guest, load, saved, tab, test } from './help.js';

const { EDITS } = await load('src/js/edits.js');

// The page's clock moves 40 ms with every frame that is drawn, so a slow machine can't skip any words.
// Without sound the edits follow this clock.
const steady = () => {
  let time = performance.now();
  performance.now = () => time;
  const tick = () => {
    time += 40;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
async function open(device, options = {}) {
  const p = await (await device({ setup: steady, ...options })).page();
  await guest(p);
  await tab(p, 'motivation');
  if (options.setup === undefined) await p.click('#q-m');
  return p;
}
const choose = async (p, name) => {
  await p.click(`#who button:text-is("${name}")`);
  await p.waitForTimeout(700); // the buttons slide into place
};
const start = (p) => p.locator('#e-go');
const ends = (p) => expect(start(p)).toBeVisible({ timeout: 90_000 }); // slow machines need a while
const box = (p, selector) => p.locator(selector).boundingBox();

test.describe.configure({ timeout: 150_000 });

for (const edit of EDITS)
  test(`${edit.name}: no word leaves the screen, then the task and Start appear together`, async ({ device }) => {
    const p = await open(device);
    await choose(p, edit.name);
    const play = await box(p, '#q-p');
    // looks at every frame until Start is there
    const seen = await p.evaluate(async (id) => {
      const { EDITS, plan } = await import('/js/edit.js');
      const pen = document.createElement('canvas').getContext('2d');
      const outside = new Set();
      const shown = new Set();
      const layouts = new Set();
      const go = document.querySelector('#e-go');
      const task = document.querySelector('#e-more');
      let together;
      let frames = 0;
      document.querySelector('#q-p').click();
      while (frames < 20) {
        await new Promise(requestAnimationFrame);
        const words = document.querySelector('#e-w');
        const visible = [go, task].map((e) => e.checkVisibility());
        if (!visible.includes(true)) words.getAnimations().forEach((a) => a.finish());
        const lines = [...words.children].map((line) => {
          const style = getComputedStyle(line);
          pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const ink = pen.measureText(line.textContent);
          const range = document.createRange();
          range.selectNodeContents(line);
          const r = range.getBoundingClientRect();
          const base = r.top + ink.fontBoundingBoxAscent;
          return [r.left, r.right, base - ink.actualBoundingBoxAscent, base + ink.actualBoundingBoxDescent];
        });
        const text = [...words.children].map((line) => line.textContent).join(' ');
        if (text) shown.add(text);
        for (const [left, right, top, bottom] of lines)
          if (left < -1 || right > innerWidth + 1 || top < 0 || bottom > innerHeight) outside.add(text);
        if (visible.includes(true)) {
          frames++;
          together ??= visible.every(Boolean);
          layouts.add(JSON.stringify(lines.map((line) => line.map(Math.round))));
        }
      }
      const cuts = plan(EDITS.find((e) => e.id === id)).cuts.map((c) => c.text.toUpperCase());
      return {
        outside: [...outside],
        missed: cuts.filter((c) => !shown.has(c)).length,
        together,
        layouts: layouts.size,
      };
    }, edit.id);
    expect(seen.outside).toEqual([]);
    expect(seen.missed, 'cuts that never appeared').toBe(0);
    expect(seen.together).toBe(true);
    expect(seen.layouts, 'the last words stand still').toBe(1);
    await expect(start(p)).toBeFocused();
    // Start slides to where Play was
    const away = async () => {
      const go = await box(p, '#e-go');
      return Math.max(...['x', 'y', 'width', 'height'].map((side) => Math.abs(go[side] - play[side])));
    };
    await expect.poll(away).toBeLessThan(1);
  });

test('Enter and Space do nothing during the edit, and your own words become the task', async ({ device }) => {
  const p = await open(device);
  await choose(p, 'David Goggins');
  await p.click('#q-p');
  await p.waitForSelector('#e-w span');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Space');
  await expect(start(p)).toBeHidden();
  await expect(p.locator('#e-task')).toBeHidden();
  await expect(p.locator('#e-x')).toBeVisible();
  expect(await saved(p, 'pm:session')).toBeNull();
  await ends(p);
  await p.fill('#e-task', 'Call the bank');
  await start(p).click();
  await at(p, 'session');
  const session = await saved(p, 'pm:session');
  expect(session.task).toBe('Call the bank');
  expect(session.end).toBeGreaterThan(Date.now());
});

test('close halfway and play again', async ({ device }) => {
  const p = await open(device);
  await choose(p, 'David Goggins');
  await p.click('#q-p');
  await p.waitForSelector('#e-w span');
  await p.keyboard.press('Escape');
  await expect(p.locator('#edit')).toBeHidden();
  await p.waitForTimeout(4500);
  await expect(start(p)).toBeHidden();
  await p.click('#q-p');
  await expect(start(p)).toBeHidden();
  await ends(p);
});

test('the window changes size in the middle', async ({ device }) => {
  const p = await open(device);
  await choose(p, 'David Goggins');
  await p.click('#q-p');
  await p.waitForSelector('#e-w span');
  await p.setViewportSize({ width: 844, height: 390 });
  await ends(p);
  await p.waitForTimeout(600);
  const [play, go, task] = [await box(p, '#q-p'), await box(p, '#e-go'), await box(p, '#e-task')];
  expect(Math.abs(play.x - go.x) + Math.abs(play.y - go.y)).toBeLessThan(1);
  expect(task.y + task.height).toBeLessThanOrEqual(390);
});

test('with a session open, the button goes back to it and never starts it again', async ({ device }) => {
  const p = await open(device);
  await p.click('#q-g');
  await at(p, 'session');
  const { id } = await saved(p, 'pm:session');
  await p.click('#back');
  await tab(p, 'motivation');
  await choose(p, 'David Goggins');
  await p.click('#q-p');
  await expect(start(p)).toHaveText('Back to your session', { timeout: 90_000 });
  await expect(p.locator('#e-task')).toBeHidden();
  await start(p).click();
  await at(p, 'session');
  expect((await saved(p, 'pm:session')).id).toBe(id);
});

test('reduced motion shows the last words, the task and Start right away', async ({ device }) => {
  const p = await open(device, { reducedMotion: 'reduce' });
  await p.click('#q-p');
  await expect(start(p)).toBeVisible({ timeout: 500 });
  await expect(p.locator('#e-task')).toBeVisible();
  await expect(p.locator('#e-w')).not.toBeEmpty();
});

test('an edit reaches Start when its sound can’t be loaded', async ({ device }) => {
  const { page, context } = await device({ setup: steady, offlineOk: true });
  await context.route('**/assets/edit/**', (route) => route.abort());
  const p = await page();
  await guest(p);
  await tab(p, 'motivation');
  await choose(p, 'David Goggins');
  await p.click('#q-p');
  await ends(p);
});

test('every person has a narrator line', async ({ device }) => {
  const p = await open(device);
  for (const edit of EDITS) {
    await p.click(`#who button:text-is("${edit.name}")`);
    await expect(p.locator('#by small')).toHaveText(edit.silent ? 'Words and music' : 'Read by an AI narrator');
  }
});

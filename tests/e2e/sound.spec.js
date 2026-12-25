// Fonts and sound, in every browser: the files are really decoded and played, not only asked for.
import { at, expect, guest, tab, test } from './help.js';

// notes the length of every sound that starts
const listen = () => {
  window.played = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...when) {
    window.played.push(this.buffer.duration);
    return start.apply(this, when);
  };
};
const heard = (p, from, to) =>
  expect
    .poll(() => p.evaluate(([a, b]) => window.played.some((s) => s > a && s < b), [from, to]), { timeout: 20_000 })
    .toBe(true);

test('both fonts are the app’s own', async ({ device }) => {
  const p = await (await device()).page();
  const fonts = await p.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
  });
  expect([...new Set(fonts)].sort()).toEqual(['Cond', 'Sofia']);
});

test('rain, focus music and a performance are played', async ({ device }) => {
  test.slow();
  const p = await (await device({ setup: listen })).page();
  await guest(p);
  await tab(p, 'motivation');
  await p.click('#q-p');
  await heard(p, 3, 60); // the voice with its music
  // the words follow the sound, so this takes as long as it does for a person
  await expect(p.locator('#e-go')).toBeVisible({ timeout: 60_000 });
  await p.evaluate(() => (window.played = []));
  await p.click('#e-go');
  await at(p, 'session');
  await heard(p, 1, 60); // the drop
  await p.click('#snd [data-s=rain]');
  await heard(p, 61.5, 62.5);
  await p.click('#snd [data-s=focus]');
  await heard(p, 97.5, 98.5);
});

test('the title breaks in the same place in every browser', async ({ device }) => {
  const p = await (await device()).page();
  await guest(p);
  const lines = await p.evaluate(async () => {
    await document.fonts.ready;
    const text = document.querySelector('#h').firstChild;
    const top = (word) => {
      const range = document.createRange();
      range.setStart(text, text.data.indexOf(word));
      range.setEnd(text, text.data.indexOf(word) + 1);
      return range.getBoundingClientRect().top;
    };
    return { are: top('are') - top('What'), you: top('you') - top('What'), avoiding: top('avoiding') - top('you') };
  });
  expect(Math.abs(lines.are)).toBeLessThan(5);
  expect(lines.you).toBeGreaterThan(20);
  expect(Math.abs(lines.avoiding)).toBeLessThan(5);
});

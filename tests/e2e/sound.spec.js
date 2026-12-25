// Fonts and sound, in every browser: the files are really decoded and played, not only asked for.
import { at, expect, guest, settled, tab, test } from './help.js';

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

/* ---------- phones. A real iPhone can't be tested here, so this stands in for one. */
// Its sound only wakes up inside the end of a tap, takes a moment for that, and can be interrupted by a call.
const iPhone = () => {
  window.contexts = [];
  window.started = []; // [seconds, was the sound awake?]
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...when) {
    window.started.push([this.buffer.duration, this.context.state]);
    return start.apply(this, when);
  };
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    now = 'suspended';
    constructor() {
      super();
      window.contexts.push(this);
    }
    get state() {
      return this.now || 'suspended';
    }
    become(state) {
      this.now = state;
      this.dispatchEvent(new Event('statechange'));
    }
    async resume() {
      const type = window.event?.type;
      const seen = this.now === 'interrupted' && type === 'visibilitychange';
      if (!seen && !['pointerup', 'touchend', 'click', 'keydown'].includes(type)) throw Error('not allowed');
      super.resume().catch(() => {});
      setTimeout(() => this.become('running'), 400);
    }
  };
  window.types = [];
  const session = {
    get type() {
      return window.types.at(-1) || 'auto';
    },
    set type(type) {
      window.types.push(type);
    },
  };
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
};
// the same, before iOS 16.4: no audioSession, but the name of an iPhone
const oldIPhone = `(${iPhone})();
  Object.defineProperty(navigator, 'audioSession', { value: undefined });
  Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X)' });
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    window.silence = this;
    return play.call(this);
  };`;
const state = (p) => p.evaluate(() => window.contexts.map((c) => c.state).join());
const type = (p) => p.evaluate(() => navigator.audioSession.type);
const tapGuest = async (p) => {
  await p.tap('#look');
  await at(p, 'tour');
  await settled(p);
  await p.tap('#t-x');
  await at(p, 'focus');
  await settled(p);
};

test('with touch, the first tap starts the sound', async ({ device }) => {
  const setup = () => {
    window.contexts = [];
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor() {
        super();
        window.contexts.push(this);
      }
    };
  };
  const p = await (await device({ hasTouch: true, setup })).page();
  expect(await state(p)).toBe('');
  await p.tap('#look');
  await expect.poll(() => state(p)).toBe('running');
});

test('on an iPhone, a sound that is asked for while the sound wakes up is played after that', async ({ device }) => {
  const p = await (await device({ hasTouch: true, setup: iPhone })).page();
  await tapGuest(p);
  await p.tap('#quick');
  await at(p, 'session');
  await settled(p);
  const awake = (from, to) =>
    p.evaluate(([a, b]) => window.started.filter(([s]) => s > a && s < b).map(([, state]) => state), [from, to]);
  await p.tap('#snd [data-s=rain]');
  // WebKit can note a sound of the old page in the new one, so nothing may be on its way during the refresh
  await expect.poll(() => awake(61.5, 62.5)).toHaveLength(1);
  await p.reload();
  await at(p, 'session');
  await settled(p);
  expect(await state(p)).toBe('');
  await p.tap('#pause'); // the very first tap: its own effect, and the rain that was still chosen
  expect(await type(p)).toBe('playback');
  await expect.poll(() => awake(0, 5)).toEqual(['running']);
  await expect.poll(() => awake(61.5, 62.5)).toHaveLength(1);
  expect(await state(p)).toBe('running');
});

test('on an iPhone, silent mode only mutes the small effects', async ({ device }) => {
  const p = await (await device({ hasTouch: true, setup: iPhone })).page();
  await tapGuest(p);
  expect(await type(p)).toBe('ambient');
  await p.tap('#quick');
  await at(p, 'session');
  await settled(p);
  for (const name of ['rain', 'focus']) {
    await p.tap(`#snd [data-s=${name}]`);
    expect(await type(p)).toBe('playback'); // at once, inside the tap
    await p.tap('#snd [data-s=""]');
    await expect.poll(() => type(p)).toBe('ambient');
  }
  await p.tap('#back');
  await at(p, 'focus');
  await settled(p);
  await p.tap('nav [data-go=motivation]');
  await settled(p);
  await p.tap('#q-p');
  expect(await type(p)).toBe('playback');
  await expect
    .poll(() => p.evaluate(() => window.started.some(([s, awake]) => s > 3 && awake === 'running')))
    .toBe(true);
  await p.tap('#e-x');
  await expect.poll(() => type(p)).toBe('ambient');
  // a muted performance leaves the person's own music alone
  await settled(p);
  await p.tap('#q-m');
  await p.tap('#q-p');
  await p.waitForTimeout(500);
  expect(await type(p)).toBe('ambient');
});

test('on an iPhone, the sound comes back after a call or the lock screen', async ({ device }) => {
  const p = await (await device({ hasTouch: true, setup: iPhone })).page();
  await tapGuest(p);
  await expect.poll(() => state(p)).toBe('running');
  const interrupt = () => p.evaluate(() => window.contexts[0].become('interrupted'));
  await interrupt();
  await p.tap('nav [data-go=motivation]');
  await expect.poll(() => state(p)).toBe('running');
  await interrupt();
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => state(p)).toBe('running');
});

test('an older iPhone gets a silent audio element, only while something plays', async ({ device }) => {
  const p = await (await device({ hasTouch: true, setup: oldIPhone })).page();
  const silence = () => p.evaluate(() => window.silence && !window.silence.paused);
  await tapGuest(p);
  await p.tap('#quick');
  await at(p, 'session');
  await settled(p);
  expect(await silence()).toBeFalsy();
  await p.tap('#snd [data-s=rain]');
  await expect.poll(silence).toBe(true);
  await p.tap('#snd [data-s=""]');
  await expect.poll(silence).toBe(false);
});

// The brain: with WebGL2, and the second way to draw it without (js/brain2d.js).
import { at, expect, guest, saved, test } from './help.js';

test.describe.configure({ timeout: 120_000 });
const SMALL = { width: 640, height: 400 };
const flat = (p) => p.evaluate(() => !!document.querySelector('#gl').getContext('2d'));
const drawn = (p) => expect(p.locator('#gl')).toHaveClass(/on/, { timeout: 30_000 });
// how much of the picture is red, and how much isn't black, from 0 to 1
const colors = (p) =>
  p.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    // from a small copy, so the test never changes how the app's own canvas is drawn
    const copy = Object.assign(document.createElement('canvas'), { width: 320, height: 200 });
    const c = copy.getContext('2d', { willReadFrequently: true });
    c.drawImage(document.querySelector('#gl'), 0, 0, 320, 200);
    const { data } = c.getImageData(0, 0, 320, 200);
    let red = 0;
    let light = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 80 && data[i] > data[i + 1] * 2.2) red++;
      if (data[i] > 30) light++;
    }
    return { red: (red * 4) / data.length, light: (light * 4) / data.length };
  });
const progressTo = (p, part) =>
  p.evaluate((part) => {
    const s = JSON.parse(localStorage.getItem('pm:session'));
    s.left = s.min * 60 * (1 - part);
    s.end = 0;
    localStorage.setItem('pm:session', JSON.stringify(s));
    dispatchEvent(new StorageEvent('storage', { key: 'pm:session' }));
  }, part);

test('without WebGL2 the red is the real progress, in small steps', async ({ device }) => {
  const d = await device({ noWebGL: true, viewport: SMALL, reducedMotion: 'reduce' });
  const p = await d.page();
  await drawn(p);
  expect(await flat(p)).toBe(true);
  await expect.poll(async () => (await colors(p)).light).toBeGreaterThan(0.02);
  expect((await colors(p)).red).toBeLessThan(0.002);
  await guest(p);
  await p.click('#quick');
  await at(p, 'session');
  const red = []; // of the part of the brain that is on screen
  for (const part of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
    await progressTo(p, part * 0.999);
    await p.waitForTimeout(700);
    const now = await colors(p);
    red.push(now.red / now.light);
  }
  expect(red[0]).toBeLessThan(0.005);
  expect(red[5]).toBeGreaterThan(0.55);
  for (let i = 1; i < 5; i++) expect(red[i], `step ${i} of ${red}`).toBeGreaterThan(red[i - 1] + 0.02);
  // half a minute further is a little more red, not a jump
  await progressTo(p, 0.5);
  await p.waitForTimeout(700);
  const before = (await colors(p)).red;
  await progressTo(p, 0.52);
  await p.waitForTimeout(700);
  const more = (await colors(p)).red - before;
  expect(more).toBeGreaterThan(0);
  expect(more).toBeLessThan(0.05);
  expect((await saved(p, 'pm:session')).end).toBe(0);
});

test('without WebGL2 a performance and the drop are drawn too', async ({ device }) => {
  const d = await device({ noWebGL: true, viewport: SMALL });
  const p = await d.page();
  await guest(p);
  await drawn(p);
  await p.click('nav [data-go=motivation]');
  await p.click('#q-p');
  await p.waitForSelector('#e-w span');
  await expect.poll(async () => (await colors(p)).red).toBeGreaterThan(0.01);
  await expect(p.locator('#e-go')).toBeVisible({ timeout: 90_000 });
  await p.click('#e-go');
  await at(p, 'session');
  await expect.poll(async () => (await colors(p)).light).toBeGreaterThan(0.3);
});

test('without WebGL2 no light piles up at the edges when the brain swells with the sound', async ({ device }) => {
  const d = await device({ noWebGL: true, viewport: SMALL });
  const p = await d.page();
  const brightest = await p.evaluate(async () => {
    const { flatBrain } = await import('/js/brain2d.js');
    const cv = Object.assign(document.createElement('canvas'), { width: 640, height: 400 });
    const draw = await flatBrain(cv);
    const far = [];
    // the middle of the brain is above, below, left and right of the screen
    for (const [x, y] of [[320, -300], [320, 700], [-300, 200], [940, 200]]) {
      const pose = { x, y, s: 2600, lx: -0.5, ly: -0.6, r: 0, p: 0.5, d: 1, b: 0.6, k: 0, v: 1, e: 0.5, z: -9 };
      for (let i = 0; i < 40; i++) draw({ ...pose, burst: 0, wave: -9, grow: 1.5, t: 1 + i * 0.04, cleared: !i });
      const copy = Object.assign(document.createElement('canvas'), { width: 640, height: 400 });
      const c = copy.getContext('2d', { willReadFrequently: true });
      c.drawImage(cv, 0, 0);
      const mean = (...area) => {
        const { data } = c.getImageData(...area);
        return data.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / (data.length * 0.75);
      };
      // the outermost two pixels against the ones just inside
      const sides = [
        [[0, 0, 640, 2], [0, 8, 640, 2]],
        [[0, 398, 640, 2], [0, 390, 640, 2]],
        [[0, 0, 2, 400], [8, 0, 2, 400]],
        [[638, 0, 2, 400], [630, 0, 2, 400]],
      ];
      far.push(...sides.map(([edge, inside]) => mean(...edge) - mean(...inside)));
    }
    return Math.max(...far);
  });
  expect(brightest).toBeLessThan(12);
});

const hook = (then) => `
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
    const gl = get.call(this, kind, ...more);
    if (kind === 'webgl2' && gl && this.id === 'gl') (${then})(gl);
    return gl;
  };`;
// These are about WebGL2 itself, so they need a browser that has it.
const needsWebGL = async (p) =>
  test.skip(
    !(await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))),
    'this browser has no WebGL2 on this machine, so there is nothing to fail or lose',
  );

test('a shader that fails, and graphics that are lost for good, lead to the second way', async ({ device, noWebGL }) => {
  test.skip(noWebGL, 'WebGL2 is turned off');
  const broken = await device({ brain: true, viewport: SMALL, setup: hook('(gl) => (gl.getShaderParameter = () => false)') });
  const p = await broken.page();
  await needsWebGL(p);
  await drawn(p);
  expect(await flat(p)).toBe(true);

  const d = await device({ brain: true, viewport: SMALL, setup: hook('(gl) => (window.gl = gl)') });
  const q = await d.page();
  await drawn(q);
  expect(await q.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.includes('brain2d')))).toBe(false);
  await q.evaluate(() => (window.lose = window.gl.getExtension('WEBGL_lose_context')).loseContext());
  await expect.poll(() => q.evaluate(() => !!document.querySelector('#gl.on')?.getContext('2d')), { timeout: 30_000 }).toBe(true);
  await expect(q.locator('#gl')).toHaveCount(1);
});

test('graphics that come back are used again', async ({ device, noWebGL }) => {
  test.skip(noWebGL, 'WebGL2 is turned off');
  const d = await device({ brain: true, viewport: SMALL, setup: hook('(gl) => (window.gl = gl)') });
  const p = await d.page();
  await needsWebGL(p);
  await drawn(p);
  await p.evaluate(() => (window.lose = window.gl.getExtension('WEBGL_lose_context')).loseContext());
  await p.waitForTimeout(500);
  await p.evaluate(() => window.lose.restoreContext());
  await p.waitForTimeout(4000);
  expect(await flat(p)).toBe(false);
  expect(await p.evaluate(() => window.gl.isContextLost() || window.gl.getError())).toBe(0);
});

// With WebGL2 the light follows the mouse a little. Here it is where the pictures were made.
const park = (p) => p.mouse.move(SMALL.width * 0.269, SMALL.height * 0.273);
test('both ways look the same', async ({ device, noWebGL }) => {
  test.skip(noWebGL, 'WebGL2 is turned off');
  const pictures = [];
  for (const off of [false, true]) {
    const d = await device({ brain: true, noWebGL: off, viewport: SMALL, reducedMotion: 'reduce' });
    const p = await d.page();
    if (!off) await needsWebGL(p);
    await drawn(p);
    await guest(p);
    await park(p);
    await p.waitForTimeout(2500);
    const focus = await p.screenshot();
    await p.click('#quick');
    await at(p, 'session');
    await park(p);
    await progressTo(p, 0.5);
    await p.waitForTimeout(3000);
    pictures.push([focus, await p.screenshot(), p]);
  }
  const [[focus, session, p], [flatFocus, flatSession]] = pictures;
  const difference = (a, b) =>
    p.evaluate(
      async (files) => {
        const [one, two] = await Promise.all(
          files.map(async (file) => {
            const image = new Image();
            image.src = `data:image/png;base64,${file}`;
            await image.decode();
            const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
            const g = c.getContext('2d');
            g.drawImage(image, 0, 0);
            return g.getImageData(0, 0, c.width, c.height).data;
          }),
        );
        return one.reduce((sum, v, i) => sum + Math.abs(v - two[i]), 0) / one.length;
      },
      [a, b].map((f) => f.toString('base64')),
    );
  // of 255
  expect(await difference(focus, flatFocus)).toBeLessThan(2);
  expect(await difference(session, flatSession)).toBeLessThan(5);
});

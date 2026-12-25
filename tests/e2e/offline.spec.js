// No internet, two devices, lost answers, and the copy of the app that sw.js keeps.
import { readFileSync } from 'node:fs';
import * as h from './help.js';
import {
  noInternet,
  accountTotal,
  allSent,
  at,
  expect,
  finishOne,
  signIn,
  signOut,
  signUp,
  startSite,
  tab,
  test,
  uidOf,
} from './help.js';

const ready = (p) =>
  p.evaluate(async () => {
    await navigator.serviceWorker.ready;
    while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 50));
  });
const enter = async (p, email) => {
  await signIn(p, email);
  await at(p, 'focus');
  await allSent(p);
};
async function person(device, options) {
  const d = await device({ offlineOk: true, ...options });
  const p = await d.page();
  await signUp(p, h.newEmail());
  await allSent(p);
  return { ...d, p, uid: await uidOf(p) };
}

test('sessions finished offline reach the account later, once', async ({ device }) => {
  const site = await startSite();
  const { context, p, uid } = await person(device, { serviceWorkers: 'allow', address: site.url });
  await ready(p);
  await noInternet({ context }, site, true);
  await finishOne(p);
  await p.reload();
  await at(p, 'focus');
  await finishOne(p);
  await expect(p.locator('#figs')).toContainText('100 grit');
  await p.click('#set');
  await expect(p.locator('#s-w')).toContainText('saved here');
  await p.click('#s-x');
  expect(await accountTotal(uid)).toBe('0/0');
  await noInternet({ context }, site, false);
  await allSent(p);
  expect(await accountTotal(uid)).toBe('50/2');
  await p.reload();
  await at(p, 'focus');
  await p.waitForTimeout(1000);
  expect(await accountTotal(uid)).toBe('50/2');
  await site.close();
});

test('without WebGL2 the brain is also there without internet, after one visit', async ({ device }) => {
  const site = await startSite();
  const { context, page } = await device({ offlineOk: true, serviceWorkers: 'allow', address: site.url, noWebGL: true, brain: true });
  const p = await page();
  await ready(p);
  const kept = () =>
    p.evaluate(async () => {
      const all = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
      return all.flat().filter((file) => file.url.includes('/brain2d/')).length;
    });
  await expect.poll(kept, { timeout: 40_000 }).toBe(9);
  await noInternet({ context }, site, true);
  await p.reload();
  await expect(p.locator('#gl')).toHaveClass(/on/, { timeout: 30_000 });
  expect(await p.evaluate(() => !!document.querySelector('#gl').getContext('2d'))).toBe(true);
  await site.close();
});

test('the account saved it but the answer got lost: still once', async ({ device }) => {
  const { context, p, uid } = await person(device);
  let lose = true;
  await context.route('**/documents:commit', async (route) => {
    if (!lose) return route.continue();
    await route.fetch();
    return route.abort();
  });
  await finishOne(p);
  await expect.poll(() => accountTotal(uid)).toBe('25/1');
  await p.waitForTimeout(300);
  expect(await h.waitingFor(p)).toBe(1);
  lose = false;
  await p.reload();
  await at(p, 'focus');
  await allSent(p);
  expect(await accountTotal(uid)).toBe('25/1');
});

test('two devices add up', async ({ device }) => {
  test.slow(); // two brains at once
  const { email, uid } = await h.account({ dailyActivity: { '2026-09-01': { focusMinutes: 30, sessions: 1 } } });
  const devices = await Promise.all([1, 2].map(() => device({ offlineOk: true })));
  const [p, q] = await Promise.all(devices.map((d) => d.page()));
  await enter(p, email);
  await enter(q, email);
  await Promise.all(devices.map((d) => d.context.setOffline(true)));
  await finishOne(p);
  await finishOne(p);
  await finishOne(q);
  await Promise.all(devices.map((d) => d.context.setOffline(false)));
  await Promise.all([allSent(p), allSent(q)]);
  expect(await accountTotal(uid)).toBe('105/4');
  await Promise.all([finishOne(p), finishOne(q)]);
  await Promise.all([allSent(p), allSent(q)]);
  expect(await accountTotal(uid)).toBe('155/6');
  await q.reload();
  await at(q, 'focus');
  await tab(q, 'stats');
  await expect(q.locator('#recs')).toContainText('Total sessions6');
});

test('signing out with unsaved work asks first', async ({ device }) => {
  const { context, p, uid } = await person(device);
  await context.setOffline(true);
  await finishOne(p);
  const leave = async () => {
    await p.click('#set');
    await p.click('#o-out');
    await p.click('#d-y');
    await expect(p.locator('#d-t')).toHaveText('Not saved yet');
  };
  await leave();
  await p.click('#d-n');
  await context.setOffline(false);
  await p.evaluate(() => dispatchEvent(new Event('online')));
  await allSent(p);
  expect(await accountTotal(uid)).toBe('25/1');
  await signOut(p);
});

test('a login that ran out loses nothing', async ({ device }) => {
  const { email, uid } = await h.account({});
  const { page, context } = await device({ offlineOk: true });
  const p = await page();
  await enter(p, email);
  await context.setOffline(true);
  await finishOne(p);
  await p.evaluate(
    () =>
      new Promise((done) => {
        indexedDB.open('firebaseLocalStorageDb').onsuccess = ({ target: { result: db } }) => {
          const all = db.transaction('firebaseLocalStorage', 'readwrite');
          all.objectStore('firebaseLocalStorage').clear();
          all.oncomplete = () => (db.close(), done());
        };
      }),
  );
  await context.setOffline(false);
  await p.reload();
  await expect(p.locator('#a-e')).toContainText('nothing is lost');
  await enter(p, email);
  expect(await accountTotal(uid)).toBe('25/1');
});

// The first version's worker always showed its saved copy first. This is that worker, on a small page.
const OLD_SITE = {
  '/index.html': '<!doctype html><title>First version</title><script src="/script.js"></script>',
  '/script.js': "navigator.serviceWorker.register('/sw.js')",
  '/sw.js': `
    addEventListener('install', (e) =>
      e.waitUntil(caches.open('procrastimate-v2').then((c) => c.addAll(['/', '/index.html', '/script.js']))));
    addEventListener('fetch', (e) =>
      e.respondWith(caches.match(e.request).then((copy) => copy || fetch(e.request))));`,
};
test('someone who used the first version gets the new one, and updates after that', async ({ device }) => {
  const site = await startSite(OLD_SITE);
  const { page, context } = await device({
    address: site.url,
    serviceWorkers: 'allow',
    opening: true,
    offlineOk: true,
  });
  let p = await page();
  await p.evaluate(async () => void (await navigator.serviceWorker.ready));
  await p.reload();
  await ready(p);
  expect(await p.evaluate(() => caches.keys())).toEqual(['procrastimate-v2']);
  await p.close();
  site.extra = {}; // the new version goes online
  p = await page();
  await expect(p).toHaveTitle('ProcrastiMate');
  await at(p, 'door');
  await expect.poll(() => p.evaluate(() => caches.keys())).toEqual(['pm-app-1', 'pm-media-2']);
  const next = readFileSync(`${h.SRC}/index.html`, 'utf8').replace('<head>', '<head><meta name="next-version">');
  site.extra = { '/index.html': next };
  await p.reload();
  await at(p, 'door');
  await expect(p.locator('meta[name=next-version]')).toHaveCount(1);
  await noInternet({ context }, site, true);
  await p.reload();
  await at(p, 'door');
  await expect(p.locator('meta[name=next-version]')).toHaveCount(1);
  await p.click('#look');
  await at(p, 'tour');
  await site.close();
});

test('someone who has the old background sounds gets the new ones', async ({ device }) => {
  const worker = readFileSync(`${h.SRC}/sw.js`, 'utf8').replace(/'pm-media-\d+'/, "'pm-media-0'");
  const site = await startSite({ '/sw.js': worker, '/assets/rain.mp3': 'old rain' });
  const { page } = await device({ address: site.url, serviceWorkers: 'allow', offlineOk: true });
  const p = await page();
  await ready(p);
  const rain = () => p.evaluate(async () => (await (await fetch('assets/rain.mp3')).arrayBuffer()).byteLength);
  const kept = () => p.evaluate(async () => !!(await caches.match('assets/rain.mp3')));
  expect(await rain()).toBe('old rain'.length);
  await expect.poll(kept).toBe(true);
  site.extra = {}; // the new version goes online
  await p.reload();
  await expect.poll(() => p.evaluate(() => caches.keys())).not.toContain('pm-media-0');
  expect(await rain()).toBe(readFileSync(`${h.SRC}/assets/rain.mp3`).length);
  await site.close();
});

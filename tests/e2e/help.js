// What every browser test shares: a small web server, stand-ins for everything outside, and shortcuts.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';

export { expect };
export const SRC = fileURLToPath(new URL('../../src', import.meta.url));
const ROOT = new URL('../../', import.meta.url);
// The app's files are modules without a package.json, so they are loaded as text.
export const load = (path) =>
  import(`data:text/javascript;base64,${readFileSync(new URL(path, ROOT)).toString('base64')}`);
const FIREBASE = fileURLToPath(new URL('../node_modules/firebase', import.meta.url));
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
};

/* ---------- the site. Only account.js is changed: it goes to the emulator, never to the real project. */
function toEmulator(code) {
  const changes = [
    [/projectId: '[^']+'/, "projectId: 'demo-procrastimate'"],
    [/apiKey: '[^']+'/, "apiKey: 'not-a-key'"],
    [
      'await fb.auth.authStateReady();',
      `auth.connectAuthEmulator(fb.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
       store.connectFirestoreEmulator(fb.db, '127.0.0.1', 8085);
       await fb.auth.authStateReady();`,
    ],
  ];
  for (const [from, to] of changes) {
    const next = code.replace(from, to);
    if (next === code) throw Error('account.js changed: the tests can’t point it at the emulator');
    code = next;
  }
  return code;
}
// `extra` answers some paths itself: { '/sw.js': 'code' }
export async function startSite(extra = {}) {
  const site = { extra };
  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url.split('?')[0]).replace(/\/$/, '/index.html');
    const file = join(SRC, path);
    const known = site.extra?.[path];
    if (known === undefined && (site.only || !existsSync(file) || !statSync(file).isFile()))
      return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': TYPES[extname(path)], 'Cache-Control': 'max-age=0' });
    if (known !== undefined) response.end(known);
    else if (path === '/js/account.js') response.end(toEmulator(readFileSync(file, 'utf8')));
    else createReadStream(file).pipe(response);
  });
  await new Promise((ready) => server.listen(0, ready));
  site.url = `http://localhost:${server.address().port}/`;
  site.close = () => new Promise((done) => (server.close(done), server.closeAllConnections()));
  return site;
}

/* ---------- a browser of its own, like another person or another device */
// Anything wrong in it fails the test: errors in the console, failed requests, or a request to the outside.
// options: opening = play it, brain = draw it, offlineOk = failed requests are expected, coach = (route) => ...
export const test = base.extend({
  site: [
    async ({}, use) => {
      const site = await startSite();
      await use(site);
      await site.close();
    },
    { scope: 'worker' },
  ],
  device: async ({ browser, site, contextOptions, viewport, isMobile, hasTouch }, use) => {
    const contexts = [];
    const wrong = [];
    await use(async (options = {}) => {
      const { opening, brain, offlineOk, coach, setup, address = site.url, ...rest } = options;
      const context = await browser.newContext({
        ...contextOptions,
        ...{ viewport, isMobile, hasTouch, serviceWorkers: 'block' },
        ...rest,
      });
      contexts.push(context);
      const asked = []; // files of Firebase that were loaded
      await context.route(
        (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
        (route) => {
          const url = new URL(route.request().url());
          if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
            asked.push(url.pathname);
            return route.fulfill({
              path: join(FIREBASE, url.pathname.split('/').pop()),
              contentType: 'text/javascript',
              headers: { 'Access-Control-Allow-Origin': '*' },
            });
          }
          if (url.hostname.endsWith('workers.dev') && coach) return coach(route);
          wrong.push(`asked the outside: ${url.href}`);
          return route.abort();
        },
      );
      await context.addInitScript(
        ({ opening, brain }) => {
          // already seen today, so most tests start at once
          if (!opening && !localStorage.getItem('pm:settings')) {
            const day = new Date().toLocaleDateString('en-CA');
            localStorage.setItem('pm:settings', JSON.stringify({ opening: day }));
          }
          if (brain) return;
          // drawing the brain without a graphics chip is slow, and the app works without it
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
            return kind === 'webgl2' ? null : get.call(this, kind, ...more);
          };
        },
        { opening, brain },
      );
      if (setup) await context.addInitScript(setup);
      const page = async () => {
        const p = await context.newPage();
        p.on('pageerror', (e) => wrong.push(`error: ${e.message}`));
        p.on('dialog', (d) => (wrong.push(`browser dialog: ${d.message()}`), d.dismiss()));
        p.on('console', (m) => {
          if (m.type() === 'error' && !(offlineOk && /Failed to load|ERR_|RPC_ERROR/.test(m.text())))
            wrong.push(`console: ${m.text()}`);
        });
        p.on('response', (r) => r.status() >= 400 && !offlineOk && wrong.push(`${r.status()} ${r.url()}`));
        await p.goto(address);
        if (!opening) await started(p);
        return p;
      };
      return { context, asked, page };
    });
    await Promise.all(contexts.map((c) => c.close()));
    expect(wrong).toEqual([]);
  },
});

/* ---------- shortcuts */
// Screens slide in, and a press on something that is still moving can miss it.
export const settled = (p) =>
  p.waitForFunction(() =>
    document.getAnimations().every((a) => {
      const inside = document.querySelector('main').contains(a.effect.target);
      return !inside || a.playState === 'finished' || a.effect.getTiming().iterations === Infinity;
    }),
  );
export const started = async (p) => {
  await p.waitForFunction(() => document.body.dataset.at !== 'intro');
  await settled(p);
};
export const at = (p, screen) => expect(p.locator('body')).toHaveAttribute('data-at', screen);
export const tab = async (p, name) => {
  await p.click(`nav [data-go=${name}]`);
  await settled(p);
};
export const saved = (p, key) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
export const guest = async (p) => {
  await p.click('#look');
  await at(p, 'tour');
  await settled(p);
  await p.click('#t-x');
  await at(p, 'focus');
  await settled(p);
};
// Moves the end of the open session, as if the time had gone by.
export const endIn = (p, ms) =>
  p.evaluate((ms) => {
    const s = JSON.parse(localStorage.getItem('pm:session'));
    s.end = Date.now() + ms;
    localStorage.setItem('pm:session', JSON.stringify(s));
    dispatchEvent(new StorageEvent('storage', { key: 'pm:session' }));
  }, ms);
export async function finishOne(p, task) {
  await tab(p, 'focus');
  if (task) await p.fill('#task', task);
  await p.click(task ? '#go' : '#quick');
  await at(p, 'session');
  await endIn(p, 200);
  await at(p, 'focus');
}

/* ---------- accounts in the emulator. "Bearer owner" is the emulator's own way in, past the rules. */
export const DOCUMENTS = 'http://127.0.0.1:8085/v1/projects/demo-procrastimate/databases/(default)/documents/';
const LOGIN = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=not-a-key';
export const PASSWORD = 'secret1';

const toFire = (v) => {
  if (typeof v === 'number') return { integerValue: String(v) };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFire) } };
  return { mapValue: { fields: toFields(v) } };
};
export const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toFire(v)]));
const fromFire = (v) => {
  if ('integerValue' in v) return Number(v.integerValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFire);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return Object.values(v)[0];
};
const fromFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromFire(v)]));

export const newEmail = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}@example.com`;
export async function account(stats) {
  const email = newEmail();
  const body = JSON.stringify({ email, password: PASSWORD, returnSecureToken: true });
  const headers = { 'Content-Type': 'application/json' };
  const { localId: uid, idToken: token } = await (await fetch(LOGIN, { method: 'POST', headers, body })).json();
  if (stats) await writeDocument(uid, { name: 'Test', email, stats });
  return { email, uid, token };
}
export async function writeDocument(uid, content) {
  const answer = await fetch(`${DOCUMENTS}users/${uid}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: toFields(content) }),
  });
  expect(answer.status).toBe(200);
}
export async function readDocument(uid) {
  const answer = await fetch(`${DOCUMENTS}users/${uid}`, { headers: { Authorization: 'Bearer owner' } });
  return answer.ok ? fromFields((await answer.json()).fields) : null;
}
// "minutes/sessions" over all days
export const total = (record) => {
  const days = Object.values(record?.days || {});
  return `${days.reduce((n, d) => n + d.min, 0)}/${days.reduce((n, d) => n + d.n, 0)}`;
};
export const accountTotal = async (uid) => total((await readDocument(uid))?.data);

export async function signIn(p, email, password = PASSWORD) {
  await p.fill('#i-mail', email);
  await p.fill('#i-pass', password);
  await p.click('#a-b');
}
export async function signUp(p, email, name = 'Test') {
  await p.click('#a-s');
  await p.fill('#i-name', name);
  await signIn(p, email);
  await expect(p.locator('#door')).toBeHidden();
  if (await p.isVisible('#t-x')) await p.click('#t-x');
  await at(p, 'focus');
}
export const uidOf = async (p) => (await saved(p, 'pm:person')).uid;
export const waitingFor = async (p) => (await saved(p, `pm:todo:${await uidOf(p)}`))?.length || 0;
export const allSent = (p) =>
  p.waitForFunction(() => {
    const { uid } = JSON.parse(localStorage.getItem('pm:person'));
    return (
      localStorage.getItem(`pm:cloud:${uid}`) && !JSON.parse(localStorage.getItem(`pm:todo:${uid}`) || '[]').length
    );
  });
export async function signOut(p) {
  await p.click('#set');
  await p.click('#o-out');
  await p.click('#d-y');
  await at(p, 'door');
}

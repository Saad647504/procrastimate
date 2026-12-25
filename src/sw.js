// Keeps a copy of the app, so it also opens without internet.
// Page, styles and code: from the internet first, the copy is the backup, so nobody stays on an old version.
// Fonts, brain and sounds: from the copy first, because they never change. If one does, raise MEDIA.
const APP = 'pm-app-1';
const MEDIA = 'pm-media-2';

const APP_FILES = [
  './',
  'manifest.json',
  'css/app.css',
  ...[
    ...['account', 'brain', 'brain2d', 'coach', 'edit', 'edits', 'focus', 'main', 'motivation', 'page', 'progress'],
    ...['quotes', 'record', 'scenes', 'settings', 'sound', 'stats', 'store', 'timer'],
  ].map((name) => `js/${name}.js`),
];
const MEDIA_FILES = [
  ...['brain.webp', 'logo.svg', 'fonts/cond.woff2', 'fonts/sans.woff2'],
  ...['beat', 'dial', 'done', 'goal', 'lock', 'no', 'pause', 'reply', 'resume', 'save', 'send', 'tap'].map(
    (name) => `sfx/${name}.mp3`,
  ),
].map((file) => `assets/${file}`);

const fill = async (name, files) =>
  (await caches.open(name)).addAll(files.map((file) => new Request(file, { cache: 'reload' })));

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.all([fill(APP, APP_FILES), fill(MEDIA, MEDIA_FILES)]));
});

self.addEventListener('activate', (event) => event.waitUntil(takeOver()));
async function takeOver() {
  const old = (await caches.keys()).filter((name) => name !== APP && name !== MEDIA);
  await Promise.all(old.map((name) => caches.delete(name)));
  await self.clients.claim();
  // The old app's worker always showed its saved copy, so the page that is open now is still the old app.
  // Open it again, once, as the new one.
  if (!old.some((name) => name.startsWith('procrastimate-'))) return;
  for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Only this site's own files. Firebase and the coach are never touched.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.headers.has('range')) return;
  event.respondWith(request.url.includes('/assets/') ? copyFirst(event) : internetFirst(event));
});

function keep(event, name, answer) {
  if (answer.status !== 200) return;
  const copy = answer.clone();
  event.waitUntil(caches.open(name).then((cache) => cache.put(event.request, copy)));
}
async function copyFirst(event) {
  const copy = await caches.match(event.request);
  if (copy) return copy;
  const answer = await fetch(event.request);
  keep(event, MEDIA, answer);
  return answer;
}
async function internetFirst(event) {
  try {
    const answer = await fetch(event.request, { cache: 'no-cache' });
    keep(event, APP, answer);
    return answer;
  } catch (problem) {
    const copy =
      (await caches.match(event.request, { ignoreSearch: true })) ||
      (event.request.mode === 'navigate' && (await caches.match('./')));
    if (copy) return copy;
    throw problem;
  }
}

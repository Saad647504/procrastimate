// Starts the app and moves between the screens.
import { current } from './account.js';
import { brain } from './brain.js';
import { setupCoach } from './coach.js';
import { lengths, paint, setupFocus } from './focus.js';
import { closeEdit, openMotivation, setupMotivation } from './motivation.js';
import { $, $$, go, replay, still, view } from './page.js';
import { progress, setupProgress } from './progress.js';
import { opening, pose, setupScenes } from './scenes.js';
import { loginRanOut, setupSettings } from './settings.js';
import { sound } from './sound.js';
import * as store from './store.js';
import { isOver } from './timer.js';

// what slides in when a screen opens
const CONTENT = { session: '#clock', motivation: '#say', stats: '.wrap', coach: '.chat' };

view.go = (to) => {
  if (to !== view.at) sound.hush();
  closeEdit();
  view.at = to;
  document.body.dataset.at = to;
  $$('main > section').forEach((s) => (s.hidden = s.id !== to));
  $$('nav button').forEach((b) =>
    b.dataset.go === to ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'),
  );
  const content = $(CONTENT[to] || `#${to} .col`);
  [...content.children].forEach((e, i) => e.style.setProperty('--i', i));
  replay(content, 'in');
  if (to === 'focus') lengths();
  if (to === 'motivation') openMotivation();
  if (to === 'stats') {
    $('#stats').scrollTop = 0;
    progress();
  }
  paint();
};

// A session that is still open comes back, someone who has been here lands on Focus, everyone else on the login.
async function firstScreen() {
  if (!store.person() && store.usedOldVersion()) {
    // they used the old version: ask Firebase if they are still signed in
    const person = await current().catch(() => null);
    if (person) store.signedIn({ ...person, old: true }, null);
  }
  if (!store.person()) return 'door';
  const s = store.session();
  // one that ended while the app was closed is counted as soon as Focus opens
  return s && !isOver(s, Date.now()) ? 'session' : 'focus';
}

setupFocus();
setupMotivation();
setupProgress();
setupCoach();
setupScenes();
setupSettings();
$$('nav button').forEach((b) => {
  b.onclick = () => {
    sound.play('tap');
    go(b.dataset.go);
  };
});

const mind = brain($('#gl'), pose, still);
view.flash = mind.flash;
const first = firstScreen();
opening(mind.ready, async () => {
  go(await first);
  store.keepInSync();
});

// Someone signed in or out in another tab: start again, so nobody sees the other person's screens.
addEventListener('storage', (e) => {
  if (e.key !== null && e.key !== 'pm:person') return;
  const uid = (text) => JSON.parse(text || 'null')?.uid;
  if (e.key === null || uid(e.oldValue) !== uid(e.newValue)) location.reload();
});
store.onLoginRanOut(loginRanOut);

// Keeps a copy of the app for when there is no internet, see sw.js.
navigator.serviceWorker?.register('sw.js').catch(() => {});

// The Focus screen, the running session, and the numbers under both.
import { $, $$, ask, duration, el, go, num, since, still, toast, view } from './page.js';
import { TOUGH_LOVE } from './quotes.js';
import { sound } from './sound.js';
import { streak, today, weekSessions } from './stats.js';
import * as store from './store.js';
import * as timer from './timer.js';

const LENGTHS = [25, 45, 60];
let custom = 0; // the length the person set themselves
let shownTime = '';
let finishing = false;

export const taskName = () => $('#task').value.trim() || 'Quick focus session';
const timeText = () =>
  timer.clockText(view.session ? timer.secondsLeft(view.session, Date.now()) : view.mins * 60);

/* ---------- the clock */
function tick() {
  const s = view.session;
  const time = timeText();
  if (time !== shownTime) {
    shownTime = time;
    $('#time').replaceChildren(...[...time].map((c) => el('i', c, c === ':' ? 'c' : '')));
    if (s) $('#mini').replaceChildren(time, el('span', s.end ? '  Back to it' : '  Paused'));
  }
  document.title = s?.end ? `${time} ${s.task}` : 'ProcrastiMate';
  if (!s?.end || !store.person()) return; // nobody is signed in: it waits for them
  if (timer.isOver(s, Date.now())) return finish();
  // a heartbeat for the last ten seconds
  if (timer.secondsLeft(s, Date.now()) <= 10 && since(view.thud) > 0.94) {
    view.thud = performance.now();
    sound.play('beat');
  }
}

// Shows the newest saved state: the session, the buttons and the numbers.
export function paint() {
  const before = view.session;
  const s = (view.session = store.session());
  if (before && !s) {
    // another tab finished it or closed it
    view.done = timer.isOver(before, Date.now());
    if (view.at === 'session') return go('focus');
  }
  if (s) {
    $('#what').textContent = s.task;
    $('#info').textContent = `${duration(s.min)} session`;
    $('#pause').textContent = s.end ? 'Pause' : timer.isUntouched(s) ? 'Start' : 'Resume';
  }
  $('#mini').hidden = !s || view.at === 'session';
  $('#quick').hidden = !!s;
  $('#go').textContent = s ? 'Back to your session' : 'Lock in';
  $('#h').textContent = view.done ? 'That’s how it’s done.' : 'What are you\u00a0avoiding?';
  figures();
  shownTime = '';
  tick();
}

/* ---------- streak, sessions and grit. Grit counts up when it changes. */
let gritShown = 0;
let gritOf = ''; // whose grit is showing
let gritTimer = 0;
function figures() {
  const now = new Date();
  const d = store.data();
  const figure = (n, label) => {
    const s = el('span');
    s.append(el('b', num(n)), ' ' + label);
    return s;
  };
  const draw = () => {
    const grit = Math.round(gritShown);
    const run = streak(d.days, now);
    $('#figs').replaceChildren(
      figure(run, 'day streak'),
      figure(weekSessions(d.days, now), 'tasks this week'),
      figure(grit, 'grit'),
    );
    $('#figs2').replaceChildren(
      figure(today(d.days, now), 'today'),
      figure(run, 'day streak'),
      figure(grit, 'grit'),
    );
  };
  clearInterval(gritTimer);
  const owner = JSON.stringify(store.person());
  if (still.matches || gritOf !== owner) gritShown = d.grit; // never count on from someone else's number
  gritOf = owner;
  draw();
  if (gritShown === d.grit) return;
  const step = (d.grit - gritShown) / 24;
  let i = 0;
  gritTimer = setInterval(() => {
    gritShown = ++i >= 24 ? d.grit : gritShown + step;
    draw();
    if (i >= 24) clearInterval(gritTimer);
  }, 35);
}

/* ---------- starting, leaving and finishing */
export function begin(task, min, quiet) {
  if (store.session()) return go('session'); // never a second one
  if (!quiet) sound.play('lock');
  view.done = false;
  store.setSession(timer.create(task, min, Date.now()));
  document.activeElement?.blur();
  go('session');
  $('#session').focus({ preventScroll: true }); // not the button: the same Enter key would press it
}

async function finish() {
  if (finishing || !view.session) return;
  finishing = true;
  const mine = view.session;
  view.session = null; // so nothing below looks at a session that is over
  const counted = await store.finishSession(mine.id);
  finishing = false;
  view.done = !store.session();
  if (counted) {
    view.flash();
    sound.play('done');
    $('#task').value = '';
    toast(`${duration(counted.min)} on “${counted.task}”. You earned ${counted.min * 2} grit.`, 5000);
    if (document.hidden) notify(counted);
  }
  background('');
  if (view.at === 'session' && !store.session()) go('focus');
  else paint();
}

function notify(s) {
  if (!store.settings().notify || !('Notification' in window)) return;
  try {
    new Notification('Session done.', {
      body: `${duration(s.min)} on “${s.task}”.`,
      icon: 'assets/icon-192.png',
      tag: s.id, // the same session can't show two
    });
  } catch {} // Android only allows this through a service worker
}

/* ---------- rain or focus music behind a session */
function background(name) {
  sound.loop(name);
  store.setSetting('background', name);
  showBackground(name);
}
const showBackground = (name) =>
  $$('#snd button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === name));

/* ---------- 25, 45, 60 or your own */
export function lengths() {
  $$('#len button').forEach((b) => b.remove());
  let chosen;
  for (const min of [...LENGTHS, 0]) {
    const b = el('button');
    const on = min ? view.mins === min : custom === view.mins && !LENGTHS.includes(view.mins);
    b.type = 'button';
    b.append(el('b', min || custom || 'Set'), el('span', min || custom ? 'min' : 'custom'));
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', min ? min + ' minutes' : 'Custom length');
    if (on) chosen = b;
    b.onclick = () => {
      sound.play('dial');
      if (!min) return askLength();
      choose(min);
      $('#len [aria-pressed=true]')?.focus({ preventScroll: true });
    };
    $('#len').append(b);
  }
  if (chosen?.offsetWidth)
    $('#bar').style.transform = `translateX(${chosen.offsetLeft}px) scaleX(${chosen.offsetWidth})`;
}
function choose(min) {
  view.mins = min;
  view.done = false;
  lengths();
  paint();
}
async function askLength() {
  const typed = () => (parseInt($('#ch').value) || 0) * 60 + (parseInt($('#cm').value) || 0);
  $('#ch').value = Math.floor((custom || 90) / 60);
  $('#cm').value = (custom || 90) % 60;
  const yes = await ask({
    title: 'Set your own time',
    yes: 'Set timer',
    time: true,
    check: () => timer.lengthError(typed()),
  });
  if (!yes) return;
  custom = typed();
  choose(custom);
}

export function setupFocus() {
  $('#idle').onsubmit = (e) => {
    e.preventDefault();
    if (view.session) return go('session');
    const task = $('#task').value.trim();
    if (task) return begin(task, view.mins);
    $('#err').textContent = 'Type what you’re avoiding first.';
    sound.play('no');
    $('#task').focus();
  };
  $('#task').oninput = () => ($('#err').textContent = '');
  $('#quick').onclick = () => begin(taskName(), 25);
  $('#mini').onclick = () => go('session');
  let love = 0;
  $('#love').onclick = () => {
    const line = TOUGH_LOVE[love++ % TOUGH_LOVE.length];
    ask({ title: line, yes: 'I’m ready', no: '', loud: true }).then(() => $('#task').focus());
    sound.play('goal');
  };

  $('#pause').onclick = () => {
    const s = view.session;
    if (!s) return;
    sound.hush(0.3);
    sound.play(s.end ? 'pause' : 'resume');
    store.setSession(s.end ? timer.pause(s, Date.now()) : timer.resume(s, Date.now()));
  };
  $('#reset').onclick = () => {
    if (!view.session) return;
    sound.hush(0.3);
    sound.play('dial');
    store.setSession(timer.reset(view.session));
  };
  $('#back').onclick = () => {
    // a session that was reset and not started again is simply closed
    if (view.session && timer.isUntouched(view.session)) {
      background('');
      view.session = null;
      store.setSession(null);
    }
    go('focus');
  };
  $$('#snd button').forEach((b) => {
    b.onclick = () => {
      sound.play('tap');
      background(b.dataset.s);
    };
  });
  document.addEventListener('keydown', (e) => {
    if (view.at !== 'session' || $('dialog[open]')) return;
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      $('#pause').click();
    }
    if (e.key === 'Escape') $('#back').click();
  });

  // After a refresh the choice is still there, but browsers only allow sound after a click or a key.
  if (!store.session()) store.setSetting('background', '');
  const saved = store.settings().background;
  showBackground(saved);
  if (saved) {
    const start = () => {
      removeEventListener('pointerdown', start);
      removeEventListener('keydown', start);
      if (store.settings().background) sound.loop(store.settings().background);
    };
    addEventListener('pointerdown', start);
    addEventListener('keydown', start);
  }

  store.onChange(paint);
  setInterval(tick, 200);
  document.addEventListener('visibilitychange', tick);
  addEventListener('resize', lengths);
  document.fonts?.ready.then(lengths);
}

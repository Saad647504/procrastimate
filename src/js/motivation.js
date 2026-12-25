// The Motivation screen. Play performs one edit: every word lands when it is said, the music rolls on,
// and nothing starts until the person presses Start. That press is the drop.
import { EDITS, fit, plan, punch } from './edit.js';
import { begin, taskName } from './focus.js';
import { $, $$, el, go, narrow, replay, since, still, toast, view } from './page.js';
import { sound } from './sound.js';
import * as store from './store.js';
import { progress } from './timer.js';

let who = null; // whose lines are showing
let line = 0;
let edit = null; // the performance that is on, if any: { plan, cut, cutAt, shown, frame, below, ready, timer }

const startLabel = () => (view.session ? 'Back to your session' : `Start ${view.mins} min`);

/* ---------- choosing a person and a line */
function pick(i) {
  who = EDITS[i];
  line = 0;
  sound.warm(who);
  $$('#who button').forEach((b, j) => b.setAttribute('aria-pressed', i === j));
  showChosen(still.matches ? 'auto' : 'smooth');
  showLine();
}
const showChosen = (behavior) =>
  $('#who [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior });

function showLine() {
  sizeLine();
  replay($('#say'), 'in');
  const role = who.role[0].toLowerCase() + who.role.slice(1);
  $('#by').replaceChildren(
    who.speech ? `${who.name}, a ${who.role}` : `${who.name}, ${role}`,
    el('small', who.silent ? 'Words and music' : 'Read by an AI narrator'),
  );
  labels();
}
function labels() {
  if (!who) return;
  $('#q-s').textContent = store.data().saved.some((s) => s.q === who.lines[line]) ? 'Saved' : 'Save';
  $('#q-g').textContent = startLabel();
  const mute = store.settings().mute;
  $('#q-m').setAttribute('aria-pressed', mute);
  $('#q-m').textContent = mute ? 'Unmute' : 'Mute';
  if (edit) {
    $('#e-go').textContent = startLabel();
    $('#e-go').hidden = !edit.ready;
    $('#e-more').hidden = !edit.ready || !!view.session;
  }
}

// Size and line breaks depend on the window, so this runs again whenever it changes.
function sizeLine() {
  const text = who.lines[line];
  const q = text.length < 52 ? text.replace(/([.!?]) /g, '$1\n') : text;
  const n = q.length;
  const f = n < 30 ? 1.3 : n < 45 ? 1.08 : n < 65 ? 0.92 : 0.76;
  const rows = Math.max(q.split('\n').length, n > 64 ? 4.2 : 3);
  $('#q').style.setProperty(
    '--fs',
    narrow()
      ? `min(${15.6 * Math.min(1.25, f)}vw,${8.6 * f}vh)`
      : `min(${9.2 * f}vw,${Math.min(17 * f, (innerHeight < 700 ? 34 : 50) / rows)}vh)`,
  );
  const end = punch(text);
  $('#q').replaceChildren(q.slice(0, n - end.length), el('em', end));
}

export function openMotivation() {
  who ? showLine() : pick(0);
}

/* ---------- the performance */
function play() {
  if (edit) return;
  edit = { plan: plan(who), cut: -1, cutAt: performance.now(), shown: null, frame: 0, ready: false };
  view.editPose = pose;
  place();
  $('#e-task').value = $('#task').value;
  $('#e-w').replaceChildren();
  $('#e-say').textContent = who.lines.join(' '); // the whole quote, once, for screen readers
  $('#edit').hidden = false;
  document.body.classList.add('ed');
  labels();
  $('#edit').focus({ preventScroll: true }); // not a button, so Enter and Space do nothing yet
  if (still.matches) return hold();
  sound.edit(edit.plan);
  edit.frame = requestAnimationFrame(run);
}

// Start will appear exactly where Play was. Play keeps its place in the layout while it is hidden,
// so this can be asked again after the window changes.
function place() {
  const b = $('#q-p').getBoundingClientRect();
  Object.assign($('#e-go').style, {
    left: b.left + 'px',
    top: b.top + 'px',
    minWidth: b.width + 'px',
    minHeight: 0,
    height: b.height + 'px',
  });
  // The task goes above the button. On a phone held sideways the last words need that room, so it goes below.
  edit.below = b.top - 96 - wordsTop() < 110 && b.bottom + 74 < innerHeight;
  Object.assign($('#e-more').style, {
    left: b.left + 'px',
    top: (edit.below ? b.bottom + 10 : b.top - 74) + 'px',
  });
}
const wordsTop = () => (narrow() ? 74 : 84);

// Puts words on screen as big as they fit between the top and the Start button.
function show(text, last) {
  edit.shown = [text, last];
  const button = $('#e-go').style;
  const margin = Math.max(20, innerWidth * 0.044);
  const top = wordsTop();
  const bottom = parseFloat(button.top) - (last && !edit.below ? 96 : 26); // the last words leave room for the task
  const left = last && !narrow() ? parseFloat(button.left) : margin;
  const size = fit(text.toUpperCase(), innerWidth - left - margin, bottom - top);
  Object.assign($('#e-w').style, {
    left: left + 'px',
    top: top + 'px',
    height: bottom - top + 'px',
    fontSize: size.size + 'px',
  });
  $('#e-w').replaceChildren(...size.lines.map((l) => el('span', l)));
}

// The audio clock decides which words are up, so they can't drift away from the voice.
function run() {
  if (!edit) return;
  const t = sound.clock();
  if (t >= edit.plan.end) return hold();
  edit.frame = requestAnimationFrame(run);
  const now = edit.plan.cuts.findLastIndex((c) => t >= c.at);
  if (now < 0 || now === edit.cut) return;
  edit.cut = now;
  edit.cutAt = performance.now();
  show(edit.plan.cuts[now].text, false);
  replay($('#e-w'), 'hit');
}
// The talking is over. The last words land, and once they stand still the task and Start appear
// together. The music rolls until the person decides.
function hold() {
  edit.cut = 'hold';
  edit.cutAt = performance.now();
  show(edit.plan.last, true);
  replay($('#e-w'), 'hit');
  if (still.matches) return offerStart();
  edit.timer = setTimeout(offerStart, 300);
}
function offerStart() {
  edit.ready = true;
  labels();
  $('#e-go').focus({ preventScroll: true }); // not the text field: that would open a phone's keyboard
}

export function closeEdit() {
  if (!edit) return;
  cancelAnimationFrame(edit.frame);
  clearTimeout(edit.timer);
  edit = null;
  view.editPose = null;
  $('#edit').hidden = true;
  $('#e-say').textContent = '';
  document.body.classList.remove('ed');
}

function start() {
  if (!edit?.ready) return;
  const p = edit.plan;
  const task = taskName();
  closeEdit();
  if (!still.matches) slam(p.slam || p.last);
  view.session ? go('session') : begin(task, view.mins, true);
  sound.drop(p); // on the press itself, with the clock already running
}
function slam(words) {
  view.burst = performance.now();
  const size = fit(words.toUpperCase(), innerWidth * 0.92, innerHeight * 0.7);
  $('#slam').style.fontSize = size.size + 'px';
  $('#slam').replaceChildren(...size.lines.map((l) => el('span', l)));
  replay($('#slam'), 'go');
  document.body.classList.add('dropped');
  setTimeout(() => document.body.classList.remove('dropped'), 1600);
}

/* ---------- where the brain is during an edit: a new place on every cut */
// x and y on the brain, how close, and the angle
const SHOTS = [
  [0, 0.05, 2.1, 0.2],
  [-0.2, -0.16, 3.4, 0.7],
  [0.18, 0.1, 3, -0.5],
  [-0.12, 0.26, 4.2, 1.3],
  [0.24, -0.2, 3.6, 0.1],
  [-0.26, 0.04, 5, -0.9],
  [0.1, -0.3, 4.4, 1.9],
  [0.05, 0.14, 5.6, 0.5],
  [-0.16, -0.05, 6.4, -1.4],
];
function pose() {
  const W = innerWidth;
  const H = innerHeight;
  const m = Math.max(H, W * 0.8);
  const s = since(edit.cutAt);
  // the red light is only light: the filled part is the real progress of the open session, or nothing
  const p = view.session ? Math.pow(progress(view.session, Date.now()), 0.85) : 0;
  if (edit.cut === 'hold') {
    const drift = still.matches ? 0 : s;
    const size = m * (2.2 + 0.06 * Math.sin(drift * 0.7));
    return { x: W / 2, y: H / 2, s: size, r: 0.2 + 0.02 * drift, p, b: 0.34, e: 0.55, hard: true };
  }
  const done = Math.min(1, Math.max(0, sound.clock() / edit.plan.stop));
  const [x, y, close, angle] = SHOTS[Math.max(0, edit.cut) % SHOTS.length];
  const t = Math.min(3, s);
  const zoom = close * (1 + 0.07 * t + 0.05 * Math.exp(-t * 8));
  const r = angle + t * 0.03;
  return {
    x: W / 2 - (x * Math.cos(r) - y * Math.sin(r)) * m * zoom,
    y: H / 2 - (x * Math.sin(r) + y * Math.cos(r)) * m * zoom,
    s: m * zoom,
    r,
    p,
    b: 0.3 + 0.2 * done,
    e: 0.45 + 0.95 * done,
    z: Math.hypot(x, y) * 0.95 + 0.1 + ((t * 0.42) % 0.3),
    hard: true,
  };
}

function resized() {
  if (view.at !== 'motivation' || !who) return;
  sizeLine();
  showChosen('auto');
  if (!edit) return;
  place();
  if (edit.shown) show(...edit.shown);
}

export function setupMotivation() {
  EDITS.forEach((e, i) => {
    const b = el('button', e.name);
    b.onclick = () => pick(i);
    $('#who').append(b);
  });
  sound.mute = store.settings().mute;
  $('#q-p').onclick = play;
  $('#q-g').onclick = () => (view.session ? go('session') : begin(taskName(), view.mins));
  $('#q-n').onclick = () => {
    sound.play('dial');
    line = (line + 1) % who.lines.length;
    showLine();
  };
  $('#q-m').onclick = () => {
    sound.mute = !sound.mute;
    store.setSetting('mute', sound.mute);
    labels();
    sound.play('tap');
  };
  $('#q-s').onclick = () => {
    const q = who.lines[line];
    if (store.data().saved.some((s) => s.q === q)) return toast('Already in your saved quotes.');
    store.change((d) => {
      d.saved.unshift({ q, by: who.name });
      d.grit += 3;
    });
    sound.play('save');
    toast('Saved. Find it in Stats.');
  };
  $('#e-go').onclick = start;
  // a key that was already held down when Start appeared doesn't press it
  $('#e-go').onkeydown = (e) => {
    if (e.repeat) e.preventDefault();
  };
  $('#e-task').oninput = () => ($('#task').value = $('#e-task').value);
  $('#e-task').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    start();
  };
  $('#e-x').onclick = () => {
    sound.hush();
    closeEdit();
    $('#q-p').focus({ preventScroll: true });
  };
  addEventListener('keydown', (e) => e.key === 'Escape' && edit && $('#e-x').click());
  addEventListener('resize', resized);
  document.fonts?.ready.then(resized);
  store.onChange(labels);
}

// Where the brain sits on each screen, the opening, and the four intro slides.
import { fit } from './edit.js';
import { $, $$, el, go, narrow, replay, since, still, view } from './page.js';
import { sound } from './sound.js';
import { dayKey } from './stats.js';
import * as store from './store.js';
import { clockText, progress } from './timer.js';

/* ---------- the pose: x, y and size in pixels, r = angle, p = how full, b = brightness, e = red light */
export function pose() {
  const o = place();
  const beat = Math.max(0, 1 - since(view.thud) / 0.42);
  const s = since(view.burst);
  const burst = s < 0.1 ? 1 : Math.exp(-(s - 0.1) / 0.16);
  const v = Math.max(sound.level(), beat * beat * 0.8);
  if (view.at === 'session' && s < 12) o.e = (0.25 + v * 1.1) * (1 - s / 12); // glows with the beat after the drop
  return { ...o, v, burst: burst > 0.004 && !still.matches ? burst : 0 };
}

const beside = (p) => {
  const W = innerWidth;
  const H = innerHeight;
  return narrow()
    ? { x: W * 0.5, y: H * 0.275, s: Math.min(H * 0.47, W * 1.12), r: -0.16, p }
    : { x: W * 0.73, y: H * 0.53, s: Math.min(H * 0.9, W * 0.6), r: -0.16, p };
};

function place() {
  const W = innerWidth;
  const H = innerHeight;
  switch (view.at) {
    case 'intro':
      return openingPose();
    case 'door': {
      const mail = /^\S+@\S+\.\S+$/.test($('#i-mail').value.trim());
      return beside((mail ? 0.5 : 0) + ($('#i-pass').value.length > 5 ? 0.5 : 0));
    }
    case 'tour':
      return slidePose();
    case 'session': {
      const wide = W > H;
      const cover = wide
        ? Math.max(W * 1.08, (H / 0.823) * 1.12)
        : Math.max((W / 0.823) * 1.06, H * 1.1);
      const p = view.session ? progress(view.session, Date.now()) : 0;
      return {
        x: W / 2,
        y: H * 0.5,
        s: cover * (1.62 - 0.62 * Math.pow(p, 0.8)),
        r: wide ? Math.PI / 2 : 0,
        p: Math.pow(p, 0.85),
        d: 1,
      };
    }
    case 'motivation':
      if (view.editPose) return view.editPose();
      return narrow()
        ? { x: W * 0.5, y: H * 0.3, s: H * 0.62, r: 0, p: 0, b: 0.8, e: 0.75 }
        : { x: W * 0.8, y: H * 0.56, s: H * 1.24, r: 0.2, p: 0, b: 0.8, e: 0.8 };
    case 'stats': {
      const b = $('#slot').getBoundingClientRect();
      const off = $('#stats').scrollTop;
      return {
        x: b.left + b.width / 2,
        y: b.top + off + (b.height - 30) / 2,
        s: Math.min(b.width / 0.84, (b.height - 34) * 1.04),
        r: 0,
        p: view.weekFill,
        off,
      };
    }
    case 'coach': {
      const p = view.thinking ? 0.75 : Math.min(0.5, 0.14 + view.talked * 0.09);
      const k = +view.thinking;
      return narrow() ? { x: W * 0.74, y: H * 0.15, s: H * 0.3, r: -0.3, p, k } : { ...beside(p), k };
    }
    default:
      return beside(view.done ? 1 : Math.min(1, 0.12 + (0.88 * view.mins) / 60));
  }
}

/* ---------- the opening: one heartbeat, red races through the folds, the name lands and becomes the logo */
let openedAt = 0;
let opened = false;
let openingTimers = [];

function openingPose() {
  const W = innerWidth;
  const H = innerHeight;
  const t = openedAt ? since(openedAt) : 0;
  const part = (from, length) => Math.min(1, Math.max(0, (t - from) / length));
  const x = part(0.35, 1.5);
  const ease = x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
  return {
    x: W / 2,
    y: H / 2,
    s: Math.min(H * 0.94, W * 1.16) * 4.4 ** (1 - ease) * (1 - 0.05 * part(1.85, 1.4)),
    r: 1.75 * (1 - ease),
    p: part(0.3, 1.5) ** 1.5,
    b: part(0.12, 0.25) * (1 - 0.42 * part(1.85, 0.35)),
    hard: true,
  };
}

// Plays at most once a day, then calls `next`. Any click or key skips it.
export async function opening(ready, next) {
  const today = dayKey(new Date());
  const finish = () => endOpening(next);
  if (still.matches || store.settings().opening === today) return finish();
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, finish, { once: true });
  const drawn = await Promise.race([ready, new Promise((r) => setTimeout(r, 2500, false))]);
  if (opened) return;
  if (!drawn) return finish();
  $('#word').append(
    ...[...'ProcrastiMate'].map((c, i) => {
      const box = el('span');
      const letter = el('i', c);
      letter.style.setProperty('--i', i);
      box.append(letter);
      return box;
    }),
  );
  store.setSetting('opening', today);
  openedAt = performance.now();
  const at = (ms, f) => openingTimers.push(setTimeout(f, ms));
  const hit = (name) => {
    view.thud = performance.now();
    sound.play(name);
  };
  at(120, () => hit('beat'));
  at(1780, () => {
    hit('lock');
    view.flash();
    $('#intro').classList.add('go');
  });
  at(3250, finish);
}
function endOpening(next) {
  if (opened) return;
  opened = true;
  openingTimers.forEach(clearTimeout);
  const word = $('#word');
  const logo = $('#lg');
  const landed = $('#intro').classList.contains('go');
  const from = word.getBoundingClientRect();
  const to = logo.getBoundingClientRect();
  const done = () => {
    $('#intro').remove();
    logo.style.visibility = '';
  };
  next();
  if (!landed) return done();
  logo.style.visibility = 'hidden';
  const move = `translate(${to.left - from.left}px,${to.top - from.top}px) scale(${to.width / from.width})`;
  word.animate([{ transform: 'none' }, { transform: move }], {
    duration: 750,
    easing: 'cubic-bezier(.7,0,.15,1)',
    fill: 'forwards',
  }).onfinish = done;
}

/* ---------- the four intro slides. Each one shows the real thing working. */
const SLIDES = [
  ['Lock in.', 'Name the thing you’re avoiding, set a timer, and stay with it until the brain is full.', demoTimer],
  ['Get moving.', 'Pick a voice and press Play. The music keeps rolling until you press Start. Then it drops.', demoWords],
  ['See it add up.', 'Your streak, your minutes and your goals, all in one place.', demoWeek],
  ['Talk it out.', 'Your AI coach is there whenever you get stuck.', demoCoach],
];
let slide = 0;
let fill = 0; // how full the brain is on this slide
let slideTimers = [];
const later = (f, ms) => slideTimers.push(setTimeout(f, ms));
const every = (f, ms) => {
  const id = setInterval(f, ms);
  slideTimers.push(id);
  return id;
};

function slidePose() {
  const W = innerWidth;
  const H = innerHeight;
  const p = view.thinking ? 0.75 : fill;
  const k = +view.thinking;
  return narrow()
    ? [
        { x: W / 2, y: H * 0.31, s: H * 0.6, r: -0.16, p, b: 0.75 },
        { x: W * 0.62, y: H * 0.28, s: H * 0.8, r: 0.5, p, b: 0.6 },
        { x: W * 0.5, y: H * 0.3, s: H * 0.62, r: 1.2, p, b: 0.3 },
        { x: W * 0.5, y: H * 0.3, s: H * 0.56, r: 0.1, p, k, b: 0.5 },
      ][slide]
    : [
        { x: W * 0.72, y: H * 0.52, s: Math.min(H * 1.25, W * 0.82), r: -0.16, p, b: 0.8 },
        { x: W * 0.8, y: H * 0.5, s: H * 1.7, r: 0.5, p, b: 0.6 },
        { x: W * 0.72, y: H * 0.45, s: H * 1.35, r: 1.2, p, b: 0.28 },
        { x: W * 0.72, y: H * 0.52, s: Math.min(H * 1.12, W * 0.75), r: 0.1, p, k, b: 0.55 },
      ][slide];
}

function demoTimer(box) {
  const clock = el('div', '25:00', 'dc');
  box.append(clock);
  let t = 0;
  every(() => {
    t = (t + 0.04) % 4.6;
    fill = Math.min(1, t / 3.4);
    if (!still.matches) clock.textContent = clockText(Math.round(1500 * (1 - fill)));
  }, 40);
}
function demoWords(box) {
  const words = ['Discipline', 'equals', 'freedom.'];
  const pause = [750, 1000, 2600, 500];
  const p = el('p', null, 'dq hit');
  box.append(p);
  let i = still.matches ? 1 : -1;
  const next = () => {
    i = (i + 1) % 4;
    const last = i === 2;
    if (i < 3) {
      const size = fit(words[i].toUpperCase(), box.clientWidth, box.clientHeight * 0.9);
      p.style.fontSize = size.size + 'px';
      p.textContent = size.lines[0];
      replay(p, 'hit');
      if (!still.matches) view.thud = performance.now();
      sound.play(last ? 'lock' : 'beat');
      fill = last ? 1 : 0;
      if (last) view.flash();
    }
    if (!still.matches) later(next, pause[i]);
  };
  next();
}
function demoWeek(box) {
  const minutes = [35, 60, 45, 110, 70, 90, 125];
  const chart = el('div', null, 'dw');
  minutes.forEach((min, i) => {
    const day = el('div');
    const count = el('b', still.matches ? min : 0);
    const bar = el('i');
    bar.style.height = (min / 125) * 78 + '%';
    day.style.setProperty('--i', i);
    day.append(count, bar, 'MTWTFSS'[i]);
    chart.append(day);
    let k = 0;
    later(
      () => {
        sound.play('dial');
        const id = every(() => {
          k = Math.min(1, k + 0.09);
          count.textContent = Math.round(min * k);
          fill = Math.max(fill, ((i + k) / 7) * 0.9);
          if (k === 1) clearInterval(id);
        }, 30);
      },
      250 + i * 150,
    );
  });
  box.append(chart);
}
function demoCoach(box) {
  fill = 0.12;
  const say = (text, className, ms, effect) =>
    later(() => {
      box.append(el('p', text, 'dm ' + className));
      sound.play(effect);
    }, ms);
  say('I can’t start my report.', 'me', 350, 'send');
  later(() => (view.thinking = true), 700);
  later(() => {
    view.thinking = false;
    fill = 0.5;
  }, 2100);
  say('Open the file. Write one bad sentence. That’s the whole job for now.', '', 2100, 'reply');
  say('Okay. Doing it.', 'me', 3500, 'send');
  later(() => {
    fill = 1;
    view.flash();
  }, 3700);
}

function stopSlide() {
  slideTimers.forEach((id) => clearTimeout(id));
  slideTimers = [];
  view.thinking = false;
}
function showSlide(i) {
  stopSlide();
  slide = i;
  fill = 0;
  const [title, text, demo] = SLIDES[i];
  $('#t-t').textContent = title;
  $('#t-p').textContent = text;
  $('#t-n').textContent = i === 3 ? 'Start focusing' : 'Next';
  $$('#seg button').forEach((b, j) => {
    b.className = j <= i ? 'on' : '';
    j === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current');
  });
  replay($('#tour .col'), 'in');
  $('#demo').replaceChildren();
  $('#demo').className = 'd' + i;
  demo($('#demo'));
}
function endSlides() {
  stopSlide();
  store.setSetting('tour', true);
  go('focus');
}
function toSlide(i) {
  if (i > 3) return endSlides();
  if (i < 0 || i === slide) return;
  sound.play('tap');
  showSlide(i);
}

// The slides, the first time only. After that, straight to Focus.
export function welcome() {
  if (store.settings().tour) return go('focus');
  go('tour');
  showSlide(0);
}

export function setupScenes() {
  SLIDES.forEach(([title], i) => {
    const b = el('button');
    b.setAttribute('aria-label', `Step ${i + 1} of 4: ${title}`);
    b.onclick = () => toSlide(i);
    $('#seg').append(b);
  });
  $('#t-n').onclick = () => {
    if (slide === 3) sound.play('tap');
    toSlide(slide + 1);
  };
  $('#t-x').onclick = () => {
    sound.play('tap');
    endSlides();
  };
  let from = null; // where a finger went down, for swiping
  $('#tour').addEventListener('pointerdown', (e) => {
    from = e.pointerType === 'mouse' ? null : e.clientX;
  });
  $('#tour').addEventListener('pointerup', (e) => {
    if (from !== null && Math.abs(e.clientX - from) > 50) toSlide(slide + (e.clientX < from ? 1 : -1));
    from = null;
  });
  document.addEventListener('keydown', (e) => {
    if (view.at !== 'tour') return;
    if (e.key === 'ArrowRight') toSlide(slide + 1);
    if (e.key === 'ArrowLeft') toSlide(slide - 1);
    if (e.key === 'Escape') endSlides();
  });
}

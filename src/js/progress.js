// The Stats screen. Every number comes from stats.js, nothing is kept here.
import { $, $$, duration, el, toast, view } from './page.js';
import { sound } from './sound.js';
import { achievements, dateOf, streak, totals, week, weekday, weekKey } from './stats.js';
import * as store from './store.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL_WEEK = 600; // ten hours fill the whole brain

const showDay = (key) =>
  dateOf(key).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });

export function progress() {
  const now = new Date();
  const d = store.data();
  const minutes = week(d.days, now);
  const total = minutes.reduce((a, b) => a + b, 0);
  view.weekFill = Math.min(1, total / FULL_WEEK);
  if (view.at !== 'stats') return;
  showWeek(minutes, total, weekday(now));
  showRecords(d, now);
  showAchievements(d, now);
  showGoals(d, now);
  showSaved(d);
  $('#sample').hidden = !d.sample;
}

function showWeek(minutes, total, today) {
  $('#tot').replaceChildren(
    ...(total >= 60 ? [String(Math.floor(total / 60)), el('small', 'h')] : []),
    ...(total % 60 || !total ? [String(total % 60), el('small', 'm')] : []),
  );
  const top = Math.max(60, ...minutes);
  $('#bars').replaceChildren(
    ...minutes.map((min, i) => {
      const day = el('div', null, (min ? '' : 'z') + (i === today ? ' now' : ''));
      const bar = el('i');
      day.style.setProperty('--i', i);
      bar.style.height = (min / top) * 74 + '%';
      day.append(el('b', min || (i > today ? '\u00a0' : '0')), bar, DAYS[i]);
      return day;
    }),
  );
  const label = minutes.map((min, i) => `${DAYS[i]} ${min}`).join(', ');
  $('#bars').setAttribute('aria-label', 'Minutes of focus: ' + label);
}

function showRecords(d, now) {
  const t = totals(d.days, now);
  const run = streak(d.days, now);
  const rows = [
    ['Total focus time', duration(t.min)],
    ['Average session', duration(t.average)],
    ['Longest session', duration(d.longest)],
    ['Total sessions', t.n],
    ['Current streak', `${run} ${run === 1 ? 'day' : 'days'}`],
    ['Best day', t.best ? showDay(t.best) : 'None yet'],
    ['This month', duration(t.month)],
  ];
  $('#recs').replaceChildren(
    ...rows.map(([name, value]) => {
      const row = el('div');
      row.append(el('dt', name), el('dd', value));
      return row;
    }),
  );
}

function showAchievements(d, now) {
  const a = achievements(d, now);
  const plural = (n, one, many) => (n === 1 ? one : many);
  const list = [
    ['Strong Week', a.activeDays, 5, (n) => `${n} more ${plural(n, 'day', 'days')} active in a week`],
    ['Power Hour', a.hours, 10, (n) => `${n} more hours in a week`],
    ['Goal Getter', a.goals, 3, (n) => `${n} ${plural(n, 'goal', 'goals')} to finish`],
    ['Elite Focus', a.sessions, 100, (n) => `${n} more sessions`],
  ];
  $('#ach ul').replaceChildren(
    ...list.map(([name, value, goal, missing]) => {
      const li = el('li', null, value >= goal ? 'ok' : '');
      const count = el('b');
      const bar = el('i');
      count.append(el('em', Math.min(value, goal)), '/' + goal);
      bar.style.setProperty('--p', Math.min(100, (value / goal) * 100) + '%');
      li.append(count, bar, el('strong', name), el('span', value >= goal ? 'Done' : missing(goal - value)));
      return li;
    }),
  );
}

/* ---------- weekly goals: this week's, and older ones that are still open */
function showGoals(d, now) {
  const goals = d.goals.filter((g) => g.week === weekKey(now) || !g.ok);
  $('#goals ul').replaceChildren(
    ...goals.map((g) => {
      const li = el('li', null, g.ok ? 'dn' : '');
      const check = el('button', null, 'ck');
      const remove = el('button', 'Remove', 'rm');
      check.dataset.id = g.id;
      check.setAttribute('aria-label', (g.ok ? 'Done: ' : 'Mark done: ') + g.t);
      check.setAttribute('aria-pressed', g.ok);
      check.onclick = () => toggleGoal(g.id);
      remove.setAttribute('aria-label', 'Remove goal: ' + g.t);
      remove.onclick = () => store.change((x) => (x.goals = x.goals.filter((o) => o.id !== g.id)));
      li.append(check, el('span', g.t), remove);
      return li;
    }),
  );
}
function toggleGoal(id) {
  let ok;
  store.change((d) => {
    const g = d.goals.find((o) => o.id === id);
    if (!g) return;
    ok = g.ok = !g.ok;
    if (ok) g.week = weekKey(new Date()); // an older goal finished today belongs to this week
    d.goalsDone = Math.max(0, d.goalsDone + (ok ? 1 : -1));
    d.grit = Math.max(0, d.grit + (ok ? 50 : -50));
  });
  if (ok) {
    sound.play('goal');
    view.flash();
    toast('Goal done. 50 grit earned.');
  }
  $$('.ck')
    .find((b) => b.dataset.id === id)
    ?.focus({ preventScroll: true });
}

function showSaved(d) {
  const quotes = d.saved.map((s) => {
    const li = el('li');
    const text = el('span', s.q);
    const remove = el('button', 'Remove', 'rm');
    remove.setAttribute('aria-label', 'Remove quote by ' + s.by);
    text.append(el('small', s.by));
    remove.onclick = () => store.change((x) => (x.saved = x.saved.filter((o) => o.q !== s.q)));
    li.append(text, remove);
    return li;
  });
  $('#saved ul').replaceChildren(
    ...(quotes.length ? quotes : [el('li', 'Save a quote in Motivation and it shows up here.', 'emp')]),
  );
}

export function setupProgress() {
  $('#g-f').onsubmit = (e) => {
    e.preventDefault();
    const text = $('#g-i').value.trim();
    if (!text) return $('#g-i').focus();
    $('#g-i').value = '';
    sound.play('save');
    store.change((d) =>
      d.goals.push({ id: `g${Date.now()}`, t: text, ok: false, week: weekKey(new Date()) }),
    );
  };
  $('#unsample').onclick = () => {
    sound.play('tap');
    store.clearSample();
    toast('Sample data cleared.');
  };
  store.onChange(progress);
  progress();
}

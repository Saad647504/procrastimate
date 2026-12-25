// Saving on this device. Every change reads the newest copy first, changes it and writes it back,
// so two open tabs can't overwrite each other. Each person has their own record.
import { addSession, dayKey, daysAgo, weekKey } from './stats.js';
import { isOver } from './timer.js';

// If the browser blocks storage, the app still works until it is closed.
const memory = {};
let blocked = false;
function read(key, fallback) {
  try {
    return JSON.parse(blocked ? (memory[key] ?? null) : localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  memory[key] = JSON.stringify(value);
  try {
    value === null ? localStorage.removeItem(key) : localStorage.setItem(key, memory[key]);
  } catch {
    blocked = true;
  }
}

/* ---------- who is using the app: { uid, email }, { guest: true }, or null before the first choice */
export const person = () => read('pm:person', null);
export const setPerson = (p) => write('pm:person', p);
const recordKey = () => `pm:data:${person()?.uid || 'guest'}`;

export const usedOldVersion = () => read('procrastimateStats', null) !== null;

/* ---------- settings and small facts about this device */
const DEFAULTS = { sound: true, mute: false, background: '', notify: false, opening: '', tour: false };
export const settings = () => ({ ...DEFAULTS, ...read('pm:settings', {}) });
export const setSetting = (name, value) => write('pm:settings', { ...settings(), [name]: value });

/* ---------- the person's data */
const fresh = () => ({ v: 2, days: {}, longest: 0, grit: 0, goals: [], goalsDone: 0, saved: [] });

// The sample a guest sees. Finished sessions for today, yesterday, and so on.
// prettier-ignore
const SAMPLE_DAYS = [
  [25, 25], [60], [25, 25, 60], [25, 45], [45], [60], [], [25, 25],
  [45, 45], [60], [25], [], [90], [25, 25], [45],
];
function sampleDays(now) {
  const days = {};
  SAMPLE_DAYS.forEach((list, i) => {
    if (list.length)
      days[dayKey(daysAgo(now, i))] = { min: list.reduce((a, b) => a + b, 0), n: list.length };
  });
  return days;
}
const sample = (now) => ({
  ...fresh(),
  sample: true,
  longest: 90,
  grit: 1480,
  goalsDone: 2,
  goals: [
    { id: 's1', t: 'Finish the first draft of my project', ok: true, week: weekKey(now), sample: true },
    { id: 's2', t: 'Go for three runs', ok: false, week: weekKey(now), sample: true },
  ],
  saved: [{ q: 'Discipline equals freedom.', by: 'Jocko Willink', sample: true }],
});

export function data() {
  const now = new Date();
  const d = { ...fresh(), ...read(recordKey(), person()?.uid ? {} : sample(now)) };
  if (d.sample) {
    // made again each time, so the sample always ends today
    d.days = sampleDays(now);
    d.goals.forEach((g) => g.sample && (g.week = weekKey(now)));
  }
  return d;
}

// What the person really did, without the sample: their own goals and quotes stay.
export function real(d = data()) {
  if (!d.sample) return d;
  const goals = d.goals.filter((g) => !g.sample);
  const saved = d.saved.filter((s) => !s.sample);
  const goalsDone = goals.filter((g) => g.ok).length;
  return { ...fresh(), goals, saved, goalsDone, grit: goalsDone * 50 + saved.length * 3 };
}

const listeners = [];
export const onChange = (f) => listeners.push(f);
const changed = () => listeners.forEach((f) => f());

function save(d) {
  write(recordKey(), d);
  changed();
}
export function change(edit) {
  const d = data();
  edit(d);
  save(d);
}
export const clearSample = () => save(real());
export const resetAll = () => save(fresh());

/* ---------- the open session. There is only one, shared by every tab. */
export const session = () => read('pm:session', null);
export function setSession(s) {
  write('pm:session', s);
  changed();
}

// Counts a session that is over, once, however many tabs notice. Gives it back to the tab that counted it.
export function finishSession(id) {
  const claim = () => {
    const s = session();
    if (s?.id !== id || !isOver(s, Date.now())) return null;
    write('pm:session', null);
    const d = real(); // the first real session replaces the sample
    addSession(d, s.min, new Date(s.end));
    save(d);
    return s;
  };
  if (!navigator.locks) return Promise.resolve(claim());
  return navigator.locks.request('pm-finish', async () => {
    const s = claim();
    // another tab may see the change a moment late, so it waits its turn a little longer
    if (s) await new Promise((r) => setTimeout(r, 100));
    return s;
  });
}

addEventListener('storage', (e) => (e.key === null || e.key.startsWith('pm:')) && changed());

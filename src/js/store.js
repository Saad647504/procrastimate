// Saving. A guest's record stays on this device. Someone with an account has a copy of the account's record
// here, plus a list of changes that are waiting to be sent, so the app works without internet and nothing is
// lost. Every change reads the newest copy first, so two open tabs can't overwrite each other.
import { save as saveToAccount } from './account.js';
import { EDITS } from './edits.js';
import { addWaiting, apply, fresh, fromOld, newest } from './record.js';
import { dayKey, daysAgo, weekKey } from './stats.js';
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

const remove = (key) => write(key, null);
const keys = () => {
  try {
    return blocked ? Object.keys(memory) : Object.keys(localStorage);
  } catch {
    return Object.keys(memory);
  }
};

/* ---------- who is using the app: { uid, email, name }, { guest: true }, or null before the first choice */
const GUEST = 'pm:data:guest';
const copyKey = (uid) => `pm:cloud:${uid}`; // the account's record, as it was last seen
const waitingKey = (uid) => `pm:todo:${uid}`; // changes the account doesn't have yet
export const person = () => read('pm:person', null);
export const uid = () => person()?.uid || null;

export function lookAround() {
  setSetting('used', true);
  write('pm:person', { guest: true });
}

// `guestWork` is what this person did before signing in, or null. It moves into the account once.
export function signedIn(p, guestWork) {
  for (const key of keys()) {
    const [, kind, owner] = key.match(/^pm:(cloud|todo):(.+)$/) || [];
    if (!owner || owner === p.uid) continue;
    // Someone else's login ran out here. Their changes that never reached their account are kept for them,
    // out of sight. Everything else goes.
    if (kind === 'cloud' || !read(key, []).length) remove(key);
    write('pm:session', null);
  }
  setSetting('used', true);
  write('pm:person', p);
  remove(GUEST);
  if (guestWork) act({ type: 'join', data: guestWork });
}

// Firebase says nobody is signed in any more. What is waiting stays until the same person signs in again.
export const loginRanOut = () => write('pm:person', null);

// Signing out leaves nothing of this person on the device, also nothing the old app saved here.
const PERSONAL =
  /^(pm:(person|session|data|cloud|todo)|procrastimateStats|procrastimateSettings|returningUser|lastActiveDate)/;
export function forgetPerson() {
  setSetting('background', '');
  keys()
    .filter((key) => PERSONAL.test(key))
    .forEach(remove);
}

export const usedOldVersion = () => read('procrastimateStats', null) !== null;
// Has anyone used the app in this browser? It decides between "Welcome." and "Welcome back."
export const usedBefore = () => settings().used || settings().tour || usedOldVersion();

/* ---------- settings and small facts about this device */
const DEFAULTS = { sound: true, mute: false, background: '', notify: false, opening: '', tour: false, used: false };
export const settings = () => ({ ...DEFAULTS, ...read('pm:settings', {}) });
export const setSetting = (name, value) => write('pm:settings', { ...settings(), [name]: value });

/* ---------- the person's data */
// The sample a guest sees. Finished sessions for today, yesterday, and so on.
// prettier-ignore
const SAMPLE_DAYS = [
  [25, 25], [60], [25, 25, 60], [25, 45], [45], [60], [], [25, 25],
  [45, 45], [60], [25], [], [90], [25, 25], [45],
];
function sampleDays(now) {
  const days = {};
  SAMPLE_DAYS.forEach((list, i) => {
    if (list.length) days[dayKey(daysAgo(now, i))] = { min: list.reduce((a, b) => a + b, 0), n: list.length };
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
  const id = uid();
  if (id) {
    const d = { ...fresh(), ...read(copyKey(id), {}) };
    delete d.devices;
    return waiting().reduce(apply, d);
  }
  const now = new Date();
  const d = { ...fresh(), ...read(GUEST, sample(now)) };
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
export function guestWork() {
  if (uid()) return null;
  const d = real();
  return Object.keys(d.days).length || d.goals.length || d.saved.length || d.grit ? d : null;
}

const listeners = [];
export const onChange = (f) => listeners.push(f);
const changed = () => listeners.forEach((f) => f());

// Every change to the person's data goes through here. The kinds of change are in record.js.
export function act(change) {
  const id = uid();
  if (id) {
    const list = waiting();
    // always higher than the one before, also in another tab
    const seq = Math.max(Date.now(), read('pm:seq', 0) + 1, (list.at(-1)?.seq || 0) + 1);
    write('pm:seq', seq);
    write(waitingKey(id), [...list, { ...change, seq }]);
    saveSoon();
  } else {
    const d = change.type === 'session' ? real() : data(); // the first real session replaces the sample
    write(GUEST, apply(d, change));
  }
  changed();
}
export function clearSample() {
  write(GUEST, real());
  changed();
}
export const resetAll = () => act({ type: 'reset' });

/* ---------- sending what is waiting to the account */
export const waiting = () => (uid() ? read(waitingKey(uid()), []) : []);

function device() {
  if (!read('pm:device', null)) write('pm:device', Math.random().toString(36).slice(2, 12));
  return read('pm:device', 'none'); // a random name for this browser, it says nothing about the person
}

// Adds what is waiting to what the account has now. The first time, the old app's data becomes the start of
// the new record. The old `stats` stay in the account as they are.
function nextRecord(account, me, list) {
  let record = account?.data?.v === 2 ? account.data : null;
  const isNew = !record;
  if (!record) {
    const names = EDITS.map((e) => e.name);
    record = fromOld(account?.stats, names, new Date());
    // only for someone who was still signed in from the old app: then the copy on this device is theirs
    if (me.old) record = newest(record, fromOld(read('procrastimateStats', {}), names, new Date()));
  }
  return isNew || list.length ? { record: addWaiting(record, list, device()), write: true } : { record };
}

const PATIENCE = 10000;
let atWork = null;
let soon;
const saveSoon = () => {
  clearTimeout(soon);
  soon = setTimeout(sync, 400);
};

// Sends what is waiting and gets the newest record. Answers true when the account has everything.
export function sync() {
  atWork ||= syncNow().finally(() => (atWork = null));
  return atWork;
}
async function syncNow() {
  const me = person();
  if (!me?.uid) return true;
  if (!navigator.onLine) return false;
  const work = async () => {
    const list = waiting();
    let late;
    const tooLate = new Promise((_, no) => (late = setTimeout(no, PATIENCE, Error('too slow'))));
    const sending = saveToAccount(me, (account) => nextRecord(account, me, list));
    const record = await Promise.race([sending, tooLate]).finally(() => clearTimeout(late));
    if (uid() !== me.uid) return true; // signed out while it was busy
    const last = list.at(-1)?.seq || 0;
    write(copyKey(me.uid), record);
    write(
      waitingKey(me.uid),
      waiting().filter((c) => c.seq > last),
    );
    changed();
    return true;
  };
  try {
    await (navigator.locks ? navigator.locks.request('pm-sync', work) : work()); // one tab at a time
  } catch (problem) {
    if (problem?.code === 'app/signed-out' && uid() === me.uid) signedOutElsewhere();
    return false;
  }
  return waiting().length ? syncNow() : true; // something may have been added while it was busy
}

let signedOutElsewhere = () => {};
export const onLoginRanOut = (f) => (signedOutElsewhere = f);

export function keepInSync() {
  sync();
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => !document.hidden && sync());
  setInterval(() => waiting().length && sync(), 30000);
}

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
    act({ type: 'session', min: s.min, day: dayKey(new Date(s.end)) });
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

// One person's saved record, and the only ways it can change.
//
// Every change is a small note such as { type: 'session', min: 25, day: '2026-12-24' }. The device keeps
// the notes until the account has them (see store.js). Each note has a number that only goes up, and the
// account remembers the last number it got from each device. So a note that is sent twice counts once,
// and two devices add up. No page code in here, so it can be tested on its own.
import { addSession, dateOf, weekKey } from './stats.js';

export const fresh = () => ({ v: 2, days: {}, longest: 0, grit: 0, goals: [], goalsDone: 0, saved: [] });

const MOST = 500; // goals and saved quotes, so a record can never grow too big to save
const DEVICES = 100;

const CHANGES = {
  session: (d, c) => addSession(d, c.min, dateOf(c.day)),
  coach: (d) => (d.grit += 2),
  goalAdd(d, c) {
    if (!d.goals.some((g) => g.id === c.goal.id)) d.goals = [...d.goals, { ...c.goal }].slice(-MOST);
  },
  goalSet(d, c) {
    const g = d.goals.find((o) => o.id === c.id);
    if (!g || g.ok === c.ok) return; // removed, or already done on another device
    g.ok = c.ok;
    if (c.ok) g.week = c.week; // an older goal finished today belongs to this week
    d.goalsDone = Math.max(0, d.goalsDone + (c.ok ? 1 : -1));
    d.grit = Math.max(0, d.grit + (c.ok ? 50 : -50));
  },
  goalRemove: (d, c) => (d.goals = d.goals.filter((g) => g.id !== c.id)),
  quoteAdd(d, c) {
    if (d.saved.some((s) => s.q === c.q)) return;
    d.saved = [{ q: c.q, by: c.by }, ...d.saved].slice(0, MOST);
    d.grit += 3;
  },
  quoteRemove: (d, c) => (d.saved = d.saved.filter((s) => s.q !== c.q)),
  reset: (d) => Object.assign(d, fresh()),
  // what someone did as a guest goes into their account
  join(d, c) {
    for (const [key, day] of Object.entries(c.data.days)) {
      const mine = (d.days[key] ||= { min: 0, n: 0 });
      mine.min += day.min;
      mine.n += day.n;
    }
    d.longest = Math.max(d.longest, c.data.longest);
    d.grit += c.data.grit;
    d.goalsDone += c.data.goalsDone;
    d.goals = [...d.goals, ...c.data.goals].slice(-MOST);
    d.saved = joinQuotes(c.data.saved, d.saved);
  },
};
const joinQuotes = (a, b) =>
  [...a, ...b].filter((s, i, all) => all.findIndex((o) => o.q === s.q) === i).slice(0, MOST);

export function apply(d, change) {
  CHANGES[change.type]?.(d, change);
  return d;
}

// The account's record with this device's waiting changes added, each of them once.
export function addWaiting(record, waiting, device) {
  const d = { ...fresh(), ...structuredClone(record) };
  const got = { ...d.devices };
  const last = got[device] || 0;
  for (const change of waiting) if (change.seq > last) apply(d, change);
  got[device] = Math.max(last, ...waiting.map((c) => c.seq));
  // the numbers are times, so the lowest ones are the devices not used for the longest
  const keep = Object.entries(got).sort((a, b) => b[1] - a[1]);
  d.devices = Object.fromEntries(keep.slice(0, DEVICES));
  return d;
}

/* ---------- the old app's data */
const whole = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

// Makes a record from the old `stats`. It only reads them. totalFocusTime is ignored, because the old app
// added every session to it twice: the days are right.
export function fromOld(stats, names, now) {
  const d = fresh();
  for (const [key, day] of Object.entries(stats?.dailyActivity || {})) {
    const min = whole(day?.focusMinutes);
    const n = Math.max(whole(day?.sessions), min ? 1 : 0);
    if (/^\d{4}-\d\d-\d\d$/.test(key) && n) d.days[key] = { min, n };
  }
  d.longest = whole(stats?.longestSession);
  d.grit = whole(stats?.totalXp);
  const goals = Array.isArray(stats?.weeklyGoals) ? stats.weeklyGoals : [];
  d.goals = goals
    .filter((g) => typeof g?.text === 'string' && g.text.trim())
    .map((g, i) => ({ id: `old${i}`, t: g.text.trim().slice(0, 200), ok: !!g.done, week: weekKey(now) }))
    .slice(-MOST);
  d.goalsDone = Math.max(whole(stats?.completedGoals), d.goals.filter((g) => g.ok).length);
  const quotes = Array.isArray(stats?.savedQuotesList) ? stats.savedQuotesList : [];
  d.saved = joinQuotes(
    quotes
      .filter((s) => typeof s?.text === 'string' && names.includes(s.speaker))
      .map((s) => ({ q: s.text.slice(0, 500), by: s.speaker }))
      .reverse(),
    [],
  );
  return d;
}

// The same person's old data from the account and from this device. They are copies of each other and one
// may be behind, so the higher number wins and nothing is added up.
export function newest(a, b) {
  const days = { ...a.days };
  for (const [key, day] of Object.entries(b.days))
    days[key] = {
      min: Math.max(day.min, days[key]?.min || 0),
      n: Math.max(day.n, days[key]?.n || 0),
    };
  const goals = [...a.goals, ...b.goals.filter((g) => !a.goals.some((o) => o.t === g.t))];
  return {
    ...a,
    days,
    longest: Math.max(a.longest, b.longest),
    grit: Math.max(a.grit, b.grit),
    goalsDone: Math.max(a.goalsDone, b.goalsDone),
    goals: goals.map((g, i) => ({ ...g, id: `old${i}` })),
    saved: joinQuotes(a.saved, b.saved),
  };
}

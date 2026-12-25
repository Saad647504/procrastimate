// Dates, streaks and totals. Everything is worked out from one record of finished days:
// days = { '2026-12-24': { min: 50, n: 2 } }. No page code in here, so it can be tested on its own.

const pad = (n) => String(n).padStart(2, '0');

// The person's own calendar day. (toISOString would give the day in London instead.)
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Noon, so a clock change in spring or autumn can never push the date onto another day.
export const daysAgo = (now, n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12);

export const dateOf = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

// 0 for Monday ... 6 for Sunday
export const weekday = (now) => (now.getDay() + 6) % 7;
export const weekKey = (now) => dayKey(daysAgo(now, weekday(now)));

const minutes = (days, key) => days[key]?.min || 0;
const sessions = (days, key) => days[key]?.n || 0;
const sum = (list) => list.reduce((a, b) => a + b, 0);

export const today = (days, now) => sessions(days, dayKey(now));

// Days in a row with a finished session. Today without one doesn't break it yet.
export function streak(days, now) {
  let i = today(days, now) ? 0 : 1;
  let n = 0;
  while (sessions(days, dayKey(daysAgo(now, i)))) {
    n++;
    i++;
  }
  return n;
}

// Minutes for Monday to Sunday of this week.
export const week = (days, now) =>
  Array.from({ length: 7 }, (_, i) => minutes(days, dayKey(daysAgo(now, weekday(now) - i))));

export const weekMinutes = (days, now) => sum(week(days, now));

export const weekSessions = (days, now) =>
  sum(Array.from({ length: 7 }, (_, i) => sessions(days, dayKey(daysAgo(now, weekday(now) - i)))));

export function totals(days, now) {
  const all = Object.entries(days);
  const min = sum(all.map(([, d]) => d.min));
  const n = sum(all.map(([, d]) => d.n));
  const month = dayKey(now).slice(0, 7);
  const best = all.filter(([, d]) => d.min > 0).sort((a, b) => b[1].min - a[1].min)[0];
  return {
    min,
    n,
    average: n ? Math.round(min / n) : 0,
    best: best ? best[0] : null,
    month: sum(all.filter(([key]) => key.startsWith(month)).map(([, d]) => d.min)),
  };
}

// The four achievements. The first two look at the last seven days.
export function achievements(data, now) {
  const last7 = Array.from({ length: 7 }, (_, i) => dayKey(daysAgo(now, i)));
  return {
    activeDays: last7.filter((k) => sessions(data.days, k)).length,
    hours: Math.floor(sum(last7.map((k) => minutes(data.days, k))) / 60),
    goals: data.goalsDone,
    sessions: totals(data.days, now).n,
  };
}

// The only place where a finished session is counted.
export function addSession(data, min, endedAt) {
  const day = (data.days[dayKey(endedAt)] ||= { min: 0, n: 0 });
  day.min += min;
  day.n += 1;
  data.longest = Math.max(data.longest, min);
  data.grit += min * 2;
}

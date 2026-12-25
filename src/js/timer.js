// The session clock: { id, task, min, left, end }.
// `end` is a real clock time while it runs and 0 while it is paused, `left` is the seconds left when
// it was last started or paused. Nothing counts ticks, so a hidden tab, a sleeping computer or a
// refresh can't make it wrong. No page code in here, so it can be tested on its own.

export const MAX_MINUTES = 180;

export const create = (task, min, now) => ({
  id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
  task,
  min,
  left: min * 60,
  end: now + min * 60000,
});

export const secondsLeft = (s, now) => (s.end ? Math.max(0, (s.end - now) / 1000) : s.left);
export const progress = (s, now) => 1 - secondsLeft(s, now) / (s.min * 60);
export const isRunning = (s) => s.end > 0;
export const isOver = (s, now) => s.end > 0 && s.end <= now;
export const isUntouched = (s) => !s.end && s.left === s.min * 60;

export const pause = (s, now) => ({ ...s, left: secondsLeft(s, now), end: 0 });
export const resume = (s, now) => ({ ...s, end: now + s.left * 1000 });
export const reset = (s) => ({ ...s, left: s.min * 60, end: 0 });

export function clockText(seconds) {
  const s = Math.ceil(seconds - 0.001);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const lengthError = (min) =>
  min < 1 ? 'Pick at least 1 minute.' : min > MAX_MINUTES ? 'The longest session is 3 hours.' : '';

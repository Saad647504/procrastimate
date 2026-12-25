// Small helpers every screen uses, and the few things the screens share.
import { sound } from './sound.js';

export const $ = (s) => document.querySelector(s);
export const $$ = (s) => [...document.querySelectorAll(s)];
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const narrow = () => innerWidth <= 820;

// Text always goes in as text, so nothing a person types can turn into HTML.
export const el = (tag, text, className) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (className) e.className = className;
  return e;
};
export const num = (n) => n.toLocaleString('en');
export const duration = (m) =>
  m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;

// Starts a CSS animation again from the beginning.
export function replay(e, className) {
  e.classList.remove(className);
  void e.offsetWidth;
  e.classList.add(className);
}

// What is on screen right now. The brain reads this on every frame.
export const view = {
  at: 'intro', // the screen
  mins: 25, // the chosen length
  session: null, // the open session, see timer.js
  done: false, // a session has just finished
  weekFill: 0, // how full this week makes the brain, 0 to 1
  thinking: false, // the coach is thinking
  talked: 0, // answers from the coach so far
  thud: -1e9, // when the last heartbeat landed
  burst: -1e9, // when the last drop landed
  editPose: null, // where the brain is during a Motivation edit
  go: () => {}, // main.js puts the real one here
  flash: () => {}, // a wave of light through the brain
};
export const go = (to) => view.go(to);
export const since = (t) => (performance.now() - t) / 1000;

let toastTimer;
export function toast(text, ms = 2800) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

// Shows the dialog and answers true or false. `check` may return a message that keeps it open.
export function ask({ title, text = '', yes, no = 'Cancel', time, password, check, loud }) {
  const d = $('#dl');
  d.className = loud ? 'loud' : '';
  $('#d-t').textContent = title;
  $('#d-p').textContent = text;
  $('#d-y').textContent = yes;
  $('#d-n').textContent = no;
  $('#d-n').hidden = !no;
  $('#d-time').hidden = !time;
  $('#d-pw').hidden = !password;
  $('#d-cp').hidden = true;
  $('#d-e').textContent = '';
  $('#np').value = '';
  $('#cp').value = '';
  return new Promise((answer) => {
    let said = false;
    let busy = false;
    $('#d-y').onclick = async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      const error = await check?.();
      busy = false;
      if (error) {
        sound.play('no');
        $('#d-e').textContent = error;
        return;
      }
      sound.play('tap');
      said = true;
      d.close();
    };
    d.onclose = () => answer(said);
    d.showModal();
  });
}

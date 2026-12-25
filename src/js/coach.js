// The Coach screen, and the only place that talks to the coach service.
import { $, el, view } from './page.js';
import { sound } from './sound.js';
import * as store from './store.js';

const SERVICE = 'https://procrastimate-ai.saabachaoui.workers.dev';
const PATIENCE = 15000;
const STARTERS = ['Get motivated', 'Set a goal', 'Stay accountable', 'Beat procrastination'];

const REMEMBERS = 7; // the last messages, so an answer fits the talk

// The talk so far. It is never saved, and the coach's rules are only in the service (coach-worker/).
const talk = [];

async function answer() {
  const r = await fetch(SERVICE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: talk.slice(-REMEMBERS) }),
    signal: AbortSignal.timeout(PATIENCE),
  });
  const text = r.ok && (await r.json()).response;
  if (typeof text !== 'string' || !text.trim()) throw Error('no answer');
  return text.trim();
}

function say(text, className) {
  const p = el('p', text, className);
  $('#log').append(p);
  $('#log').scrollTop = 1e6;
  return p;
}

function send(text) {
  if (view.thinking) return;
  sound.play('send');
  say(text, 'me');
  $('#starts').hidden = true;
  $('#log .oops')?.remove(); // a new message replaces an old Try again
  talk.push({ role: 'user', text });
  return waitForAnswer();
}
async function waitForAnswer() {
  view.thinking = true;
  const waiting = say('Thinking…', 'th');
  try {
    const text = await answer();
    waiting.remove();
    say(text);
    talk.push({ role: 'coach', text });
    view.talked++;
    sound.play('reply');
    store.act({ type: 'coach' });
  } catch {
    // never a made-up answer, and no grit for it
    waiting.remove();
    const sorry = say('I can’t connect right now. Try again. ', 'oops');
    const again = el('button', 'Try again', 'ln');
    again.onclick = () => {
      if (view.thinking) return;
      sorry.remove();
      waitForAnswer();
    };
    sorry.append(again);
    $('#log').scrollTop = 1e6;
    sound.play('no');
  }
  view.thinking = false;
}

export function setupCoach() {
  const hello = 'What’s been sitting on your list the longest?';
  say(hello);
  talk.push({ role: 'coach', text: hello });
  for (const text of STARTERS) {
    const b = el('button', text, 'ln');
    b.onclick = () => send(text);
    $('#starts').append(b);
  }
  $('#c-f').onsubmit = (e) => {
    e.preventDefault();
    const text = $('#c-i').value.trim();
    if (!text || view.thinking) return;
    $('#c-i').value = '';
    send(text);
  };
}

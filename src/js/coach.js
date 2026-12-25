// The Coach screen, and the only place that talks to the coach service.
import { $, el, view } from './page.js';
import { sound } from './sound.js';
import * as store from './store.js';

const SERVICE = 'https://procrastimate-ai.saabachaoui.workers.dev';
const PATIENCE = 15000;
const STARTERS = ['Get motivated', 'Set a goal', 'Stay accountable', 'Beat procrastination'];

// What the service that is online today expects. Phase 3 moves these rules to the service.
const request = (text) => ({
  message: `You are a tough motivational coach. Reply in the SAME language the user wrote in. Keep it under 50 words. Be direct and motivating. User says: ${text}`,
  temperature: 0.8,
  max_tokens: 100,
});

async function answerTo(text) {
  const r = await fetch(SERVICE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request(text)),
    signal: AbortSignal.timeout(PATIENCE),
  });
  const answer = r.ok && (await r.json()).response;
  if (typeof answer !== 'string' || !answer.trim()) throw Error('no answer');
  return answer.trim();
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
  return waitFor(text);
}
async function waitFor(text) {
  view.thinking = true;
  const waiting = say('Thinking…', 'th');
  try {
    const answer = await answerTo(text);
    waiting.remove();
    say(answer);
    view.talked++;
    sound.play('reply');
    store.change((d) => (d.grit += 2));
  } catch {
    // never a made-up answer, and no grit for it
    waiting.remove();
    const sorry = say('I can’t connect right now. Try again. ');
    const again = el('button', 'Try again', 'ln');
    again.onclick = () => {
      if (view.thinking) return;
      sorry.remove();
      waitFor(text);
    };
    sorry.append(again);
    $('#log').scrollTop = 1e6;
    sound.play('no');
  }
  view.thinking = false;
}

export function setupCoach() {
  say('What’s been sitting on your list the longest?');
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

// The login screen and the settings panel.
import * as account from './account.js';
import { $, ask, go, toast, view } from './page.js';
import { welcome } from './scenes.js';
import { sound } from './sound.js';
import { dayKey } from './stats.js';
import * as store from './store.js';

/* ---------- signing in */
let creating = false;
function showForm() {
  $('#nm').hidden = !creating;
  $('#a-t').textContent = creating ? 'Let’s get to work.' : 'Welcome back.';
  $('#a-b').textContent = creating ? 'Create account' : 'Sign in';
  $('#a-s').textContent = creating ? 'I have an account' : 'Create an account';
  $('#a-e').textContent = '';
  $('#i-pass').autocomplete = creating ? 'new-password' : 'current-password';
}
async function submit(e) {
  e.preventDefault();
  if ($('#a-b').disabled) return;
  const name = $('#i-name').value.trim();
  const email = $('#i-mail').value.trim();
  const password = $('#i-pass').value;
  let error = '';
  if (creating && !name) error = 'Add your name.';
  else if (!/^\S+@\S+\.\S+$/.test(email)) error = 'Enter a full email address.';
  else if (password.length < 6) error = 'Your password needs at least 6 characters.';
  $('#a-e').textContent = error;
  if (error) return sound.play('no');
  sound.play('tap');
  $('#a-b').disabled = true;
  try {
    const person = await (creating
      ? account.signUp(name, email, password)
      : account.signIn(email, password));
    enter(person);
    creating ? welcome() : go('focus');
    $('#i-pass').value = '';
  } catch (problem) {
    $('#a-e').textContent = account.errorText(problem);
    sound.play('no');
  }
  $('#a-b').disabled = false;
}
export function enter(person) {
  store.setPerson(person);
  view.done = false;
}

/* ---------- settings */
async function setNotifications(e) {
  const box = e.target;
  sound.play('tap');
  if (!box.checked) return store.setSetting('notify', false);
  const answer = 'Notification' in window ? await Notification.requestPermission() : 'unsupported';
  box.checked = answer === 'granted';
  store.setSetting('notify', box.checked);
  if (!box.checked) {
    $('#sd').close(); // the message would be behind the panel
    toast('Your browser is blocking notifications. Allow them in its site settings first.', 5000);
  }
}

function openSettings() {
  sound.play('tap');
  const email = store.person()?.email;
  const s = store.settings();
  $('#s-w').textContent = email || 'You’re looking around without an account.';
  $('#o-snd').checked = s.sound;
  $('#o-not').checked = s.notify && 'Notification' in window && Notification.permission === 'granted';
  $('#o-pw').hidden = !email;
  $('#o-out').textContent = email ? 'Sign out' : 'Sign in or create an account';
  $('#sd').showModal();
}

function exportData() {
  const file = new Blob([JSON.stringify(store.real(), null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `procrastimate-${dayKey(new Date())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  $('#sd').close();
  toast('Your data is downloaded.');
}

async function changePassword() {
  $('#sd').close();
  const yes = await ask({
    title: 'Change password',
    yes: 'Change it',
    password: true,
    check: async () => {
      const password = $('#np').value;
      if (password.length < 6) return 'Use at least 6 characters.';
      return account.changePassword(password).then(() => '', account.errorText);
    },
  });
  if (yes) toast('Password changed.');
}

async function reset() {
  $('#sd').close();
  const yes = await ask({
    title: 'Reset all data?',
    text: 'This deletes your sessions, goals, saved quotes and grit. You can’t undo it.',
    yes: 'Reset everything',
    no: 'Keep my data',
  });
  if (!yes) return;
  store.resetAll();
  toast('Everything is back to zero.');
}

async function leave() {
  $('#sd').close();
  if (store.person()?.uid) {
    const yes = await ask({
      title: 'Sign out?',
      text: view.session ? 'The session you have open will stop.' : 'Your progress is saved.',
      yes: 'Sign out',
      no: 'Stay',
      check: () => account.signOut().then(() => '', account.errorText),
    });
    if (!yes) return;
    sound.loop('');
    store.setSetting('background', '');
    store.setPerson(null);
    store.setSession(null);
    $('#i-mail').value = '';
  }
  creating = false;
  showForm();
  $('#i-pass').value = '';
  go('door');
}

export function setupSettings() {
  $('#auth').onsubmit = submit;
  $('#a-s').onclick = () => {
    creating = !creating;
    showForm();
  };
  $('#look').onclick = () => {
    enter({ guest: true });
    welcome();
  };
  sound.on = store.settings().sound;
  $('#set').onclick = openSettings;
  $('#s-x').onclick = () => $('#sd').close();
  $('#o-snd').onchange = (e) => {
    sound.on = e.target.checked;
    store.setSetting('sound', sound.on);
    sound.play('tap');
  };
  $('#o-not').onchange = setNotifications;
  $('#o-exp').onclick = exportData;
  $('#o-pw').onclick = changePassword;
  $('#o-res').onclick = reset;
  $('#o-out').onclick = leave;
  // a click beside a dialog closes it
  // (addEventListener, because an onclick that returns false would cancel every button inside)
  for (const d of [$('#sd'), $('#dl')]) {
    d.addEventListener('click', (e) => e.target === d && d.close());
  }
}

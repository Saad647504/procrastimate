// The login screen and the settings panel.
import * as account from './account.js';
import { $, $$, ask, go, toast } from './page.js';
import { welcome } from './scenes.js';
import { sound } from './sound.js';
import { dayKey } from './stats.js';
import * as store from './store.js';

/* ---------- signing in */
let creating = false;
function showForm() {
  $('#nm').hidden = !creating;
  const hello = store.usedBefore() ? 'Welcome back.' : 'Welcome.';
  $('#a-t').textContent = creating ? 'Let’s get to work.' : hello;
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
    const person = await (creating ? account.signUp(name, email, password) : account.signIn(email, password));
    await enter(person, creating);
    $('#i-pass').value = '';
    creating ? welcome() : go('focus');
  } catch (problem) {
    $('#a-e').textContent = account.errorText(problem);
    sound.play('no');
  }
  $('#a-b').disabled = false;
}
// What someone did as a guest goes into a new account. For an account that already exists they decide,
// because it could be somebody else's.
async function enter(person, isNew) {
  let work = store.guestWork();
  if (work && !isNew) {
    const add = await ask({
      title: 'Bring your guest progress?',
      text: 'You did something here before signing in. Add it to this account, or leave it out.',
      yes: 'Add it',
      no: 'Leave it out',
    });
    if (!add) work = null;
  }
  store.signedIn(person, work);
  if (!(await store.sync()))
    toast('I can’t load your progress right now. It comes back as soon as I can connect.', 6000);
}
// A message for the login screen, kept over the reload.
export function loginRanOut() {
  store.loginRanOut();
  sessionStorage.setItem('pm:note', 'You’ve been signed out. Sign in again, nothing is lost.');
  location.reload();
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
  const late = store.waiting().length
    ? ' Your latest progress is saved here and goes to your account when you’re online.'
    : '';
  $('#s-w').textContent = email ? email + (late && '.' + late) : 'You’re looking around without an account.';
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
      try {
        await account.changePassword(password, $('#cp').value);
        return '';
      } catch (problem) {
        if (problem?.code !== 'auth/requires-recent-login') return account.errorText(problem);
        $('#d-cp').hidden = false;
        $('#cp').focus();
        return 'It’s been a while. Type your current password too.';
      }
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
  if (!store.uid()) {
    creating = false;
    showForm();
    $('#i-pass').value = '';
    return go('door');
  }
  let saved;
  const yes = await ask({
    title: 'Sign out?',
    text: store.session() ? 'The session you have open will stop.' : 'Your progress stays in your account.',
    yes: 'Sign out',
    no: 'Stay',
    check: async () => {
      saved = await store.sync();
    },
  });
  if (!yes) return;
  if (!saved) {
    const anyway = await ask({
      title: 'Not saved yet',
      text: 'Your latest progress isn’t in your account yet, because I can’t connect. If you sign out now, it’s gone.',
      yes: 'Sign out anyway',
      no: 'Stay signed in',
    });
    if (!anyway) return;
  }
  await account.signOut();
  store.forgetPerson();
  // a fresh page, so nothing they typed or read is left on any screen
  $$('input').forEach((i) => (i.value = ''));
  location.reload();
}

export function setupSettings() {
  $('#auth').onsubmit = submit;
  $('#a-s').onclick = () => {
    creating = !creating;
    showForm();
  };
  $('#look').onclick = () => {
    store.lookAround();
    welcome();
  };
  showForm();
  const note = sessionStorage.getItem('pm:note');
  sessionStorage.removeItem('pm:note');
  if (note) $('#a-e').textContent = note;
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

// Everything that talks to Firebase: signing in and out, and one person's document in the database.
// Firebase is only downloaded when someone needs it, so the opening and guest mode work without it.
const VERSION = 'https://www.gstatic.com/firebasejs/10.7.1';
// This is public by design. The Firestore rules decide who may read what.
const CONFIG = {
  apiKey: 'AIzaSyBxr4anU3K7Czr7oDlBUxxUBaqqGnaQZKE',
  authDomain: 'procrastimate-44a7a.firebaseapp.com',
  projectId: 'procrastimate-44a7a',
  storageBucket: 'procrastimate-44a7a.firebasestorage.app',
  messagingSenderId: '622528461077',
  appId: '1:622528461077:web:783e8acfc52639ed8ad11c',
  measurementId: 'G-ZMHYEMPDJE',
};

const LEFT = 'pm:left'; // signed out while Firebase could not be reached

let loading = null;
function firebase() {
  loading ||= load().catch((problem) => {
    loading = null; // so the next try starts again
    throw problem;
  });
  return loading;
}
async function load() {
  const files = ['app', 'auth', 'firestore-lite'].map((name) => `${VERSION}/firebase-${name}.js`);
  // Firefox never tries an import again after it failed once. So first see if the files can be reached.
  await Promise.all(
    files.map(async (file) => {
      const answer = await fetch(file);
      if (!answer.ok) throw Error(`${answer.status} ${file}`);
      await answer.blob();
    }),
  );
  const [app, auth, store] = await Promise.all(files.map((file) => import(file)));
  const it = app.initializeApp(CONFIG);
  // The same places to stay signed in as getAuth(), but without its pop-up part: this app has no pop-ups,
  // and in Safari that part loads another script from Google.
  const persistence = [
    auth.indexedDBLocalPersistence,
    auth.browserLocalPersistence,
    auth.browserSessionPersistence,
  ];
  const fb = { ...auth, ...store, auth: auth.initializeAuth(it, { persistence }), db: store.getFirestore(it) };
  await fb.auth.authStateReady();
  try {
    if (localStorage.getItem(LEFT)) {
      await fb.signOut(fb.auth);
      localStorage.removeItem(LEFT);
    }
  } catch {} // no storage in this browser: then nothing was kept either
  return fb;
}
const asPerson = (user, name) => ({ uid: user.uid, email: user.email, name: name || user.displayName || '' });

export async function signIn(email, password) {
  const fb = await firebase();
  return asPerson((await fb.signInWithEmailAndPassword(fb.auth, email, password)).user);
}
export async function signUp(name, email, password) {
  const fb = await firebase();
  const { user } = await fb.createUserWithEmailAndPassword(fb.auth, email, password);
  await fb.updateProfile(user, { displayName: name }).catch(() => {}); // the account exists either way
  return asPerson(user, name);
}
// Always works. Without internet Firebase may not be here to do it, then it happens as soon as it is.
export async function signOut() {
  try {
    if (!loading) throw Error('not loaded');
    const fb = await loading;
    await fb.signOut(fb.auth);
  } catch {
    try {
      localStorage.setItem(LEFT, '1');
    } catch {}
  }
}
// Someone who signed in before this version is still signed in with Firebase.
export async function current() {
  const { auth } = await firebase();
  return auth.currentUser && asPerson(auth.currentUser);
}

// Firebase wants a recent sign in before a new password. Then `now`, the current password, is needed too.
export async function changePassword(password, now) {
  const fb = await firebase();
  const user = fb.auth.currentUser;
  if (!user) throw { code: 'app/signed-out' };
  if (now) {
    const proof = fb.EmailAuthProvider.credential(user.email, now);
    await fb.reauthenticateWithCredential(user, proof).catch((problem) => {
      throw /credential|wrong-password/.test(problem?.code) ? { code: 'app/wrong-current' } : problem;
    });
  }
  await fb.updatePassword(user, password);
}

// Reads the person's document and writes the next record in one step (a transaction). If another device
// saves at the same moment, Firebase does it again with the newest document, so nothing is overwritten.
export async function save(person, next) {
  const fb = await firebase();
  if (fb.auth.currentUser?.uid !== person.uid) throw { code: 'app/signed-out' };
  const ref = fb.doc(fb.db, 'users', person.uid);
  return fb.runTransaction(fb.db, async (step) => {
    const found = await step.get(ref);
    const { record, write } = next(found.exists() ? found.data() : null);
    const lastActive = fb.serverTimestamp();
    if (write && found.exists()) step.update(ref, { data: record, lastActive });
    else if (write)
      step.set(ref, {
        name: person.name || '',
        email: person.email,
        createdAt: lastActive,
        lastActive,
        data: record,
      });
    return record;
  });
}

const MESSAGES = {
  'auth/invalid-credential': 'That email and password don’t match.',
  'auth/invalid-login-credentials': 'That email and password don’t match.',
  'auth/wrong-password': 'That email and password don’t match.',
  'auth/user-not-found': 'That email and password don’t match.',
  'auth/invalid-email': 'Enter a full email address.',
  'auth/user-disabled': 'This account has been turned off.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Your password needs at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'app/wrong-current': 'That’s not your current password.',
  'app/signed-out': 'You’ve been signed out. Sign in again first.',
};
// Anything else is most likely the connection.
export const errorText = (problem) =>
  MESSAGES[problem?.code] ||
  (navigator.onLine
    ? 'I can’t connect right now. Try again.'
    : 'You’re offline. Connect to the internet and try again.');

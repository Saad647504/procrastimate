// Signing in and out with Firebase. It is only downloaded when someone needs it.
const VERSION = 'https://www.gstatic.com/firebasejs/10.7.1';
// This is public by design. The Firestore rules decide who may read what.
const CONFIG = {
  apiKey: 'AIzaSyBxr4anU3K7Czr7oDlBUxxUBaqqGnaQZKE',
  authDomain: 'procrastimate-44a7a.firebaseapp.com',
  projectId: 'procrastimate-44a7a',
  storageBucket: 'procrastimate-44a7a.firebasestorage.app',
  messagingSenderId: '622528461077',
  appId: '1:622528461077:web:783e8acfc52639ed8ad11c',
  measurementId: 'G-ZMHYEMPDJE'
};

let auth = null; // { sdk, auth }
async function firebase() {
  if (auth) return auth;
  const [app, sdk] = await Promise.all([import(`${VERSION}/firebase-app.js`), import(`${VERSION}/firebase-auth.js`)]);
  auth = { sdk, auth: sdk.getAuth(app.initializeApp(CONFIG)) };
  await auth.auth.authStateReady();
  return auth;
}
const asPerson = (user) => ({ uid: user.uid, email: user.email });

export async function signIn(email, password) {
  const { sdk, auth } = await firebase();
  return asPerson((await sdk.signInWithEmailAndPassword(auth, email, password)).user);
}
export async function signUp(name, email, password) {
  const { sdk, auth } = await firebase();
  const { user } = await sdk.createUserWithEmailAndPassword(auth, email, password);
  await sdk.updateProfile(user, { displayName: name }).catch(() => {}); // the account exists either way
  return asPerson(user);
}
export async function signOut() {
  const { sdk, auth } = await firebase();
  await sdk.signOut(auth);
}
// Someone who signed in before this version is still signed in with Firebase.
export async function current() {
  const { auth } = await firebase();
  return auth.currentUser && asPerson(auth.currentUser);
}
export async function changePassword(password) {
  const { sdk, auth } = await firebase();
  if (!auth.currentUser) throw { code: 'auth/requires-recent-login' };
  await sdk.updatePassword(auth.currentUser, password);
}

const MESSAGES = {
  'auth/invalid-credential': 'That email and password don’t match.',
  'auth/invalid-login-credentials': 'That email and password don’t match.',
  'auth/wrong-password': 'That email and password don’t match.',
  'auth/user-not-found': 'That email and password don’t match.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Your password needs at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/requires-recent-login': 'Sign out, sign in again, then change it.',
};
// Anything else is most likely the connection.
export const errorText = (e) => MESSAGES[e?.code] || 'I can’t connect right now. Try again.';

import { getApps, initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { getDatabase } from 'firebase/database';
import { getFunctions } from 'firebase/functions';

import { firebaseAppName, firebaseConfig } from './firebaseConfig';
import { PATHS } from './firebasePaths';

function normalizeDatabaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withProtocol).toString();
  } catch {
    throw new Error(`Firebase databaseURL is invalid: "${rawUrl}". Use VITE_FIREBASE_DATABASE_URL with a full URL like https://your-project-default-rtdb.firebaseio.com`);
  }
}

if (!firebaseConfig.projectId || !firebaseConfig.databaseURL) {
  throw new Error('Firebase configuration is missing projectId or databaseURL. Check VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_DATABASE_URL.');
}

const databaseURL = normalizeDatabaseUrl(firebaseConfig.databaseURL);


export const app = getApps().find(existingApp => existingApp.name === firebaseAppName) || initializeApp(firebaseConfig, firebaseAppName);

// App Check is opt-in via VITE_FIREBASE_APPCHECK_SITE_KEY (a reCAPTCHA v3 site key
// from Firebase Console → App Check → register app). Without it, this is a no-op —
// safe to leave unset until App Check enforcement is configured in the console.
const appCheckSiteKey = import.meta.env?.VITE_FIREBASE_APPCHECK_SITE_KEY;
if (appCheckSiteKey) {
  if (import.meta.env.DEV) {
    // Lets localhost pass App Check during development without solving a real
    // reCAPTCHA — register the printed token under App Check → Debug tokens.
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env?.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN || true;
  }
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

// Use localStorage persistence (with in-memory fallback) instead of the default
// IndexedDB persistence, which can hang auth initialization in some browsers/
// sandboxed contexts and leave signInAnonymously() permanently pending.
let _auth;
_auth = getAuth(app);
export const auth = _auth;
export const db = getDatabase(app, databaseURL);
// Callable Cloud Functions live in us-central1 (the deploy region). Used for the
// server-authoritative paths (placeBet, changeMyEmail, reserveAccountIdentity,
// admin ops). See functions/DEPLOY.md.
export const functions = getFunctions(app, 'us-central1');

let authPromise = null;

// Resolve the current user (persisted email/pw or anonymous), else sign in
// anonymously — retrying a few times so a transient network blip doesn't leave
// the app unauthenticated (which would make every DB read permission-denied).
async function establishAuth() {
  const existing = await new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => { unsub(); resolve(user || null); });
  });
  if (existing) return existing;
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const cred = await signInAnonymously(auth); // eslint-disable-line no-await-in-loop
      return cred?.user || null;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); // eslint-disable-line no-await-in-loop
    }
  }
  console.error('Anonymous auth failed after retries', lastErr);
  return null;
}

// Ensures Firebase auth is available for DB access. Waits for the first auth-state
// resolution (so a persisted Email/Password session is restored, not clobbered) and
// only falls back to anonymous sign-in when no user is present. A failed attempt is
// NOT cached — the next call retries — so the app can self-heal after a blip.
export function ensureAuth() {
  if (!authPromise) {
    authPromise = establishAuth().then((user) => {
      if (!user) authPromise = null; // don't memoize a failure; let the next call retry
      return user;
    });
  }
  return authPromise;
}

// Re-establish anonymous guest access after an end-user signs out, so read/write
// DB access (which requires auth != null) keeps working for guests. Resets the
// memoized promise so subsequent ensureAuth() calls reflect the new state.
export function resetToAnonymousAuth() {
  authPromise = null;
  return ensureAuth();
}

export { PATHS };

// Stands in for firebase/auth, over Supabase Auth. Firebase's error codes are kept for the ones the screens check.
import { supabase, uidOf } from './client.js';

const toUser = u => (u ? { uid: uidOf(u), email: u.email || null, isAnonymous: u.is_anonymous === true, displayName: u.user_metadata?.displayName || null, emailVerified: !!u.email_confirmed_at,
  getIdToken: async () => (await supabase.auth.getSession()).data?.session?.access_token || null } : null);
const CODES = { invalid_credentials: 'auth/invalid-credential', user_not_found: 'auth/user-not-found', user_banned: 'auth/user-disabled', email_exists: 'auth/email-already-in-use', user_already_exists: 'auth/email-already-in-use',
  weak_password: 'auth/weak-password', over_request_rate_limit: 'app/rate-limited', over_email_send_rate_limit: 'app/rate-limited' };
const wrap = error => Object.assign(new Error(error.message), { code: CODES[error.code] || (error.status === 400 ? 'auth/invalid-credential' : `auth/${error.code || 'unknown'}`) });
const must = ({ data, error }) => { if (error) throw wrap(error); return data; };

const auth = { currentUser: null };
supabase.auth.getSession().then(({ data }) => { auth.currentUser = toUser(data?.session?.user); });
supabase.auth.onAuthStateChange((_event, session) => { auth.currentUser = toUser(session?.user); });

export const getAuth = () => auth;
export function onAuthStateChanged(_auth, callback) {
  let first = true;
  supabase.auth.getSession().then(({ data }) => { auth.currentUser = toUser(data?.session?.user); callback(auth.currentUser); first = false; });
  const { data } = supabase.auth.onAuthStateChange((_event, session) => { if (!first) callback(toUser(session?.user)); });
  return () => data.subscription.unsubscribe();
}
export const signInAnonymously = async () => ({ user: toUser(must(await supabase.auth.signInAnonymously()).user) });
export const signInWithEmailAndPassword = async (_a, email, password) => ({ user: toUser(must(await supabase.auth.signInWithPassword({ email, password })).user) });
export const createUserWithEmailAndPassword = async (_a, email, password) => ({ user: toUser(must(await supabase.auth.signUp({ email, password })).user) });
export const signOut = async () => { must(await supabase.auth.signOut()); };
export const sendPasswordResetEmail = async (_a, email) => { must(await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/koc/` })); };
export const updatePassword = async (_user, password) => { must(await supabase.auth.updateUser({ password })); };
export const updateProfile = async (_user, { displayName }) => { if (displayName !== undefined) must(await supabase.auth.updateUser({ data: { displayName } })); };
export const sendEmailVerification = async user => { if (user?.email) await supabase.auth.resend({ type: 'signup', email: user.email }); };
export const reauthenticateWithCredential = async (_user, credential) => { must(await supabase.auth.signInWithPassword(credential)); };
export const confirmPasswordReset = async (_a, _code, password) => { must(await supabase.auth.updateUser({ password })); };
export const verifyPasswordResetCode = async () => { throw Object.assign(new Error('Open the reset link from your e-mail.'), { code: 'auth/unsupported' }); };
export const EmailAuthProvider = { credential: (email, password) => ({ email, password }) };

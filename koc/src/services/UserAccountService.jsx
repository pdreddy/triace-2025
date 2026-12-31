import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  signInWithEmailAndPassword,
  signOut,
  reauthenticateWithCredential,
  updatePassword,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification,
  verifyPasswordResetCode,
  confirmPasswordReset
} from 'firebase/auth';
import { get, ref, serverTimestamp, update } from 'firebase/database';

import { auth, db, resetToAnonymousAuth } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';

/* ────────────────────────────────────────────────────────────────
   Validation helpers (pure — safe to unit test)
   ──────────────────────────────────────────────────────────────── */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email) {
  return EMAIL_RE.test(String(email || '').trim());
}

// Normalize a phone to digits (keep a leading +). Used for storage + dup detection.
export function normalizePhone(phone) {
  const raw = String(phone || '').trim();
  const plus = raw.startsWith('+') ? '+' : '';
  return plus + raw.replace(/[^\d]/g, '');
}

export function phoneKey(phone) {
  return normalizePhone(phone).replace(/^\+/, '') || '';
}

// Returns { score 0-4, label, checks{} } — drives the strength meter + gating.
export function passwordStrength(password) {
  const pw = String(password || '');
  const checks = {
    length: pw.length >= 8,
    lower: /[a-z]/.test(pw),
    upper: /[A-Z]/.test(pw),
    number: /\d/.test(pw),
    symbol: /[^A-Za-z0-9]/.test(pw)
  };
  const met = Object.values(checks).filter(Boolean).length;
  // Strong = length + at least 3 of the character-class checks.
  const score = Math.min(4, (checks.length ? 1 : 0) + Math.max(0, met - 1));
  const labels = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'];
  return { score, label: labels[score], checks, isStrong: checks.length && met >= 4 };
}

export function validateSignup({ fullName, email, phone, password, confirmPassword }) {
  const errors = {};
  if (!String(fullName || '').trim()) errors.fullName = 'Enter your full name.';
  if (!isValidEmail(email)) errors.email = 'Enter a valid email address.';
  if (!normalizePhone(phone) || phoneKey(phone).length < 7) errors.phone = 'Enter a valid phone number.';
  if (!passwordStrength(password).isStrong) errors.password = 'Use 8+ chars with upper, lower, number, and symbol.';
  if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  return { valid: Object.keys(errors).length === 0, errors };
}

/* ────────────────────────────────────────────────────────────────
   Firebase Auth error mapping → friendly messages
   ──────────────────────────────────────────────────────────────── */

export function friendlyAuthError(code) {
  switch (code) {
    case 'auth/email-already-in-use': return 'That email is already registered. Try signing in instead.';
    case 'auth/invalid-email': return 'That email address looks invalid.';
    case 'auth/weak-password': return 'That password is too weak.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential': return 'Incorrect email or password.';
    case 'auth/user-not-found': return 'No account found for that email.';
    case 'auth/too-many-requests': return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed': return 'Network error. Check your connection and try again.';
    case 'auth/operation-not-allowed': return 'Email/password sign-in is not enabled for this project yet.';
    case 'auth/unauthorized-continue-uri': return 'This app domain is not allowlisted in Firebase for email action links. Try again, or ask an admin to add this domain in Firebase Authentication settings.';
    case 'auth/missing-email': return 'Enter your email address.';
    case 'auth/expired-action-code': return 'This reset link has expired. Request a new one.';
    case 'auth/invalid-action-code': return 'This reset link is invalid or has already been used.';
    case 'app/rate-limited': return 'Too many reset requests. Please wait a little before trying again.';
    default: return 'Something went wrong. Please try again.';
  }
}

/* ────────────────────────────────────────────────────────────────
   Duplicate detection (phone is a warning only — email is enforced by Auth)
   ──────────────────────────────────────────────────────────────── */

export async function checkPhoneExists(phone) {
  const key = phoneKey(phone);
  if (!key) return false;
  try {
    const snap = await get(ref(db, `${ACCOUNT_PATHS.phoneIndex}/${key}`));
    return snap.exists();
  } catch {
    return false;
  }
}

/* ────────────────────────────────────────────────────────────────
   Master user record
   ──────────────────────────────────────────────────────────────── */

function buildMasterUser({ uid, fullName, email, phone, emailVerified, photoURL }) {
  const now = Date.now();
  const clean = String(fullName || '').trim();
  return {
    uid,
    fullName: clean,
    displayName: clean.split(/\s+/)[0] || clean,
    email: String(email || '').trim().toLowerCase(),
    phone: normalizePhone(phone),
    photoURL: photoURL || '',
    role: 'user',
    status: 'active',
    playerId: null,
    coins: 1000,
    xp: 0,
    level: 1,
    loginProvider: 'password',
    emailVerified: !!emailVerified,
    phoneVerified: false,
    profileCompleted: false,
    createdAt: now,
    updatedAt: now,
    lastLogin: now
  };
}

export async function getMasterUser(uid) {
  if (!uid) return null;
  const snap = await get(ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}`));
  return snap.exists() ? snap.val() : null;
}

export async function touchLastLogin(uid) {
  if (!uid) return;
  await update(ref(db), {
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/lastLogin`]: Date.now(),
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/updatedAt`]: Date.now()
  }).catch(() => {});
}

/* ────────────────────────────────────────────────────────────────
   Sign up / sign in / sign out
   The password is passed only to Firebase Auth and never written to the DB.
   ──────────────────────────────────────────────────────────────── */

export async function signUp({ fullName, email, phone, password }) {
  const cred = await createUserWithEmailAndPassword(auth, String(email).trim(), password);
  const user = cred.user;

  const displayName = String(fullName || '').trim();
  if (displayName) {
    await updateProfile(user, { displayName }).catch(() => {});
  }
  // Send an ownership-proof verification email (best-effort — never blocks signup).
  await sendEmailVerification(user).catch(() => {});

  const master = buildMasterUser({
    uid: user.uid,
    fullName: displayName,
    email: user.email,
    phone,
    emailVerified: user.emailVerified,
    photoURL: user.photoURL
  });

  // Atomic fan-out: master record + phone existence index in one write.
  const updates = { [`${ACCOUNT_PATHS.masterUsers}/${user.uid}`]: master };
  const pk = phoneKey(phone);
  if (pk) updates[`${ACCOUNT_PATHS.phoneIndex}/${pk}`] = user.uid;
  await update(ref(db), updates);

  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    creationTime: user.metadata?.creationTime || null,
    master
  };
}

export async function loginWithEmail({ email, password }) {
  const cred = await signInWithEmailAndPassword(auth, String(email).trim(), password);
  await touchLastLogin(cred.user.uid);
  return cred.user;
}

export async function logoutUser() {
  await signOut(auth);
  // Restore anonymous guest access so the rest of the app keeps DB access.
  await resetToAnonymousAuth();
}

// Re-send the verification email to the signed-in account.
export async function resendVerificationEmail() {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) throw new Error('Sign in again to resend verification.');
  if (user.emailVerified) return true;
  await sendEmailVerification(user);
  return false;
}

// Reload the account from Firebase and report the latest emailVerified flag —
// used after the user clicks the link so the app can react without a full reload.
export async function refreshEmailVerified() {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return false;
  await user.reload().catch(() => {});
  return !!auth.currentUser?.emailVerified;
}

export async function updateOwnAccountProfile(uid, patch = {}) {
  const user = auth.currentUser;
  if (!uid || !user || user.uid !== uid || user.isAnonymous) throw new Error('Sign in again to edit your profile.');
  const fullName = String(patch.fullName || '').trim();
  const displayName = String(patch.displayName || fullName.split(/\s+/)[0] || '').trim();
  const phone = normalizePhone(patch.phone || '');
  const photoURL = String(patch.photoURL || '').trim();
  const now = Date.now();

  if (!fullName) throw new Error('Enter your full name.');
  await updateProfile(user, { displayName: fullName, photoURL: photoURL || null }).catch(() => {});

  const updates = {
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/fullName`]: fullName,
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/displayName`]: displayName,
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/phone`]: phone,
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/photoURL`]: photoURL,
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/updatedAt`]: now
  };
  if (patch.playerId) {
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/fullName`] = fullName;
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/displayName`] = displayName;
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/photoURL`] = photoURL;
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/nickname`] = String(patch.nickname || '').trim();
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/homeClub`] = String(patch.homeClub || '').trim();
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/city`] = String(patch.city || '').trim();
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/bio`] = String(patch.bio || '').trim();
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/normalizedName`] = fullName.toLowerCase().replace(/\s+/g, ' ');
    updates[`${ACCOUNT_PATHS.players}/${patch.playerId}/updatedAt`] = now;
  }
  await update(ref(db), updates);
}

export async function changeOwnPassword({ currentPassword, newPassword, confirmPassword }) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.email) throw new Error('Sign in again to change your password.');
  if (!passwordStrength(newPassword).isStrong) throw new Error('Use 8+ chars with upper, lower, number, and symbol.');
  if (newPassword !== confirmPassword) throw new Error('New passwords do not match.');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

/* ────────────────────────────────────────────────────────────────
   Password reset (email link) + basic abuse protection
   ──────────────────────────────────────────────────────────────── */

const RESET_LOG_KEY = 'koc_reset_log_v1';
const RESET_WINDOW_MS = 15 * 60 * 1000; // sliding window
const RESET_MAX = 3;                     // max requests per window per email
const RESET_COOLDOWN_MS = 60 * 1000;     // min gap between requests

function readResetLog() {
  try { return JSON.parse(localStorage.getItem(RESET_LOG_KEY) || '{}'); } catch { return {}; }
}

// Returns { allowed, waitMs, reason } — drives the cooldown/limit messaging.
export function resetRateStatus(email) {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return { allowed: true, waitMs: 0 };
  const now = Date.now();
  const times = (readResetLog()[key] || []).filter((t) => now - t < RESET_WINDOW_MS);
  if (times.length) {
    const sinceLast = now - times[times.length - 1];
    if (sinceLast < RESET_COOLDOWN_MS) return { allowed: false, waitMs: RESET_COOLDOWN_MS - sinceLast, reason: 'cooldown' };
  }
  if (times.length >= RESET_MAX) return { allowed: false, waitMs: RESET_WINDOW_MS - (now - times[0]), reason: 'limit' };
  return { allowed: true, waitMs: 0 };
}

function recordResetAttempt(email) {
  try {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return;
    const all = readResetLog();
    const now = Date.now();
    all[key] = [...(all[key] || []).filter((t) => now - t < RESET_WINDOW_MS), now];
    localStorage.setItem(RESET_LOG_KEY, JSON.stringify(all));
  } catch {}
}

// Send a password-reset email. The continue URL brings the user back to the
// app's login screen after they set a new password.
export async function sendResetEmail(email) {
  const addr = String(email || '').trim();
  if (!isValidEmail(addr)) { const e = new Error('invalid-email'); e.code = 'auth/invalid-email'; throw e; }
  const rate = resetRateStatus(addr);
  if (!rate.allowed) { const e = new Error('rate-limited'); e.code = 'app/rate-limited'; e.waitMs = rate.waitMs; throw e; }
  const actionCodeSettings = { url: `${window.location.origin}/login`, handleCodeInApp: false };
  await sendPasswordResetEmail(auth, addr, actionCodeSettings);
  recordResetAttempt(addr);
}

// Validate a reset action code (from the email link); resolves to the account email.
export async function verifyResetCode(oobCode) {
  return verifyPasswordResetCode(auth, oobCode);
}

// Apply a new password for a valid reset action code.
export async function confirmReset(oobCode, newPassword) {
  await confirmPasswordReset(auth, oobCode, newPassword);
}

/* ────────────────────────────────────────────────────────────────
   Captain assignment cache
   Persist a resolved captain team onto the master record so the app's
   captain toggle (header / profile) appears. No-op when already current.
   ──────────────────────────────────────────────────────────────── */

export async function syncCaptainAssignment(uid, team, masterUser) {
  if (!uid || !team?.id) return;
  if (masterUser?.captainTeamId === team.id) return;
  // NB: intentionally does NOT write `role`. The security rules only let an admin
  // change a user's role, so bundling role into this self-write would fail its
  // .validate and reject the whole atomic update — leaving captainTeamId uncached
  // and the captain toggle hidden. Role stays admin-managed (Admin → Captain Roles);
  // the captain view keys off captainTeamId, which a user may write on their own record.
  await update(ref(db), {
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/captainTeamId`]: team.id,
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/captainTeamName`]: team.name,
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/captainTeamAbbr`]: team.abbreviation || '',
    [`${ACCOUNT_PATHS.masterUsers}/${uid}/updatedAt`]: Date.now()
  }).catch(() => {});
}

export { serverTimestamp };

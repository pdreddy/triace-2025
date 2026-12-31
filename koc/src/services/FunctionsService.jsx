import { httpsCallable } from 'firebase/functions';

import { functions } from '../firebase';

/**
 * Thin, typed wrappers around the deployed Cloud Functions callables.
 * These are the server-authoritative paths (see functions/DEPLOY.md). Business
 * errors surface with the function's HttpsError code (e.g. 'already-exists',
 * 'failed-precondition') so callers can show the right message.
 */

// Human-readable message for a callable error, preferring the server's message.
export function callableErrorMessage(error, fallback = 'Something went wrong.') {
  const code = error?.code || '';
  if (code.includes('unauthenticated')) return 'Please sign in and try again.';
  if (code.includes('already-exists')) return error?.message || 'That is already in use.';
  if (code.includes('failed-precondition')) return error?.message || 'That action is not allowed right now.';
  if (code.includes('invalid-argument')) return error?.message || 'Please check your input.';
  if (code.includes('permission-denied')) return error?.message || 'Not permitted.';
  return error?.message || fallback;
}

// Server-authoritative bet placement: spends coins + records the open prediction.
export async function placeBetCallable({ scheduleId, pickTeamId, stake, ownerName }) {
  const res = await httpsCallable(functions, 'placeBet')({ scheduleId, pickTeamId, stake, ownerName });
  return res.data;
}

// Atomically reserve email/userId for the signed-in caller (uniqueness).
export async function reserveAccountIdentityCallable({ email, userId }) {
  const res = await httpsCallable(functions, 'reserveAccountIdentity')({ email, userId });
  return res.data;
}

// Change the signed-in caller's own login email (Auth + index + record).
export async function changeMyEmailCallable(newEmail) {
  const res = await httpsCallable(functions, 'changeMyEmail')({ newEmail });
  return res.data;
}

// Admin: fully unclaim a player (server bypass of owner-scoped rules).
export async function adminUnclaimPlayerCallable({ playerId, adminSecret }) {
  const res = await httpsCallable(functions, 'adminUnclaimPlayer')({ playerId, adminSecret });
  return res.data;
}

// Admin: update a player's email/phone (incl. the Firebase Auth email).
export async function adminUpdateContactCallable({ uid, email, phone, adminSecret }) {
  const res = await httpsCallable(functions, 'adminUpdateContact')({ uid, email, phone, adminSecret });
  return res.data;
}

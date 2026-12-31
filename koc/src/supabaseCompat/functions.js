// Stands in for firebase/functions: the Cloud Functions that moved are server calls; the rest say so.
import { call } from './client.js';
export const getFunctions = () => ({});
const MOVED = { placeBet: data => call('kocPlaceBet', data) };
const GONE = { reserveAccountIdentity: 'Supabase keeps e-mail addresses unique itself.', changeMyEmail: 'Change your e-mail in your account settings.', adminUnclaimPlayer: 'This admin action is not on the new server yet.', adminUpdateContact: 'This admin action is not on the new server yet.' };
export const httpsCallable = (_functions, name) => async data => {
  if (MOVED[name]) return { data: await MOVED[name](data || {}) };
  if (name === 'reserveAccountIdentity') return { data: { ok: true, email: data?.email ?? null, userId: data?.userId ?? null } };
  throw Object.assign(new Error(GONE[name] || `“${name}” is not available.`), { code: 'functions/unimplemented' });
};

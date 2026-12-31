// Stands in for firebase/functions: the Cloud Functions that moved are server calls; the rest say so.
import { call, supabase } from './client.js';
export const getFunctions = () => ({});
const MOVED = {
  placeBet: data => call('kocPlaceBet', data),
  adminUnclaimPlayer: ({ playerId }) => call('kocUnclaimPlayer', { playerId }),                       // the shared admin password is gone: your KOC organiser role is the check
  adminUpdateContact: ({ uid, email, phone }) => call('kocUpdateContact', { uid, email, phone }),
  changeMyEmail: async ({ newEmail }) => { const { error } = await supabase.auth.updateUser({ email: String(newEmail || '').trim().toLowerCase() }); if (error) throw Object.assign(new Error(error.message), { code: error.code === 'email_exists' ? 'functions/already-exists' : 'functions/internal' }); return { ok: true, email: newEmail, pending: true }; }   // Supabase mails a confirmation link first
};
export const httpsCallable = (_functions, name) => async data => {
  if (MOVED[name]) return { data: await MOVED[name](data || {}) };
  if (name === 'reserveAccountIdentity') return { data: { ok: true, email: data?.email ?? null, userId: data?.userId ?? null } };
  throw Object.assign(new Error(`“${name}” is not available.`), { code: 'functions/unimplemented' });
};

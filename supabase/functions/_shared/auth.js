// Phase D of docs/SUPABASE_APP.md: who is calling. The caller is read from Supabase Auth on every request (GET /auth/v1/user), not from the token's
// own claims, so removing an administrator or banning an account takes effect at once.
// Only app_metadata is trusted: it can be written by the service role alone. user_metadata can be edited by the person themselves and is ignored.
//   app_metadata.roles      the person's roles (packages/pprc/src/roles.js); app_metadata.admin = true still means an administrator
//   app_metadata.legacy_uid the uid an account had before it was moved to Supabase (cap_<teamId> for a captain), so ownership recorded in the tournament state still matches
import { rolesOf } from '@pprc/core/roles.js';
const NOBODY = { uid: null, admin: false, roles: [] };

export function callerFromUser(user, now = Date.now()) {
  if (!user || typeof user.id !== 'string' || !user.id) return NOBODY;
  if (user.banned_until && Date.parse(user.banned_until) > now) return NOBODY;
  const meta = user.app_metadata ?? {};
  const uid = typeof meta.legacy_uid === 'string' && meta.legacy_uid ? meta.legacy_uid : user.id;
  const roles = rolesOf(user);
  const kocTeamId = typeof meta.koc_team_id === 'string' && meta.koc_team_id ? meta.koc_team_id : null;   // the KOC team this captain runs (set when KOC accounts move)
  return { uid, admin: roles.includes('admin'), roles, anonymous: user.is_anonymous === true, email: user.email || null, ...(kocTeamId ? { kocTeamId } : {}) };
}

export const supabaseAuthenticator = ({ url, anonKey, fetchImpl = (...args) => fetch(...args) }) => async request => {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return NOBODY;
  const response = await fetchImpl(`${url.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  if (response.status === 401 || response.status === 403) return NOBODY;           // expired, revoked, or just the public anon key
  if (!response.ok) throw new Error(`Supabase Auth answered ${response.status}`);   // a failure of ours is not "signed out"
  return callerFromUser(await response.json());
};

// The database scheduler (ladder sweep, backups) is not a person: it proves itself with a shared secret in the x-cron-secret header.
// The comparison takes the same time wherever the strings differ, and no secret configured means nobody can be the scheduler.
const sameSecret = (a, b) => { let diff = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return diff === 0; };
export const withCronSecret = (secret, authenticate) => async request => {
  const sent = request.headers.get('x-cron-secret');
  if (sent && secret && secret.length >= 16 && sameSecret(sent, secret)) return { uid: 'system', admin: false, system: true };
  return authenticate(request);
};

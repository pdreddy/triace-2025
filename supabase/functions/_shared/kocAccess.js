// Who may read and write what in KOC's data. Firebase let any signed-in visitor write almost anywhere; here:
//   SEASON (koc_s3): admin and organiser:koc write everything; a captain only their own team's lineup submissions
//     (lineupSubmissions/<schedule>/<team>, lineupSubmissionMeta/<schedule>/<team>; the team is app_metadata.koc_team_id, set when KOC accounts
//     move); everyone else nothing. Older seasons (KOC2DB, KOC2DBPONEW) are read-only.
//   ACCOUNTS AND PLAYERS (the roots below): see ACCOUNT_ROOTS. A person writes their own account record and the players they own, never the
//     fields the server owns (role, coins, xp, level, rating); organisers write anything. accountIndex is server-only: Supabase Auth keeps
//     e-mail addresses unique itself. A visitor's anonymous sign-in may read what Firebase let any signed-in visitor read, and write nothing.
import { canOrganise } from '@pprc/core/roles.js';
export const MAX_OPS = 50, MAX_BYTES = 200_000;
const CAPTAIN_ROOTS = new Set(['lineupSubmissions', 'lineupSubmissionMeta']);
const SEGMENT = '[A-Za-z0-9_.:@-]{1,128}';
const PATH = new RegExp(`^(koc_s3|masterPprcUsers|players|playerSearchIndex|playerClaims|claimedRosters|claimRequests|playerAliases|ratingsMaster|playerAdmin)(/${SEGMENT}){1,12}$`);
// read: who may read the root ('signedIn' any signed-in visitor, 'owner' the person in the second segment, organisers always); write: 'owner', 'user' (any real account) or 'organiser'.
export const ACCOUNT_ROOTS = {
  masterPprcUsers: { read: 'owner', write: 'owner' }, players: { read: 'signedIn', write: 'owner' },
  playerSearchIndex: { read: 'signedIn', write: 'user' }, playerClaims: { read: 'signedIn', write: 'user' }, claimedRosters: { read: 'signedIn', write: 'user' }, claimRequests: { read: 'signedIn', write: 'user' },
  playerAliases: { read: 'signedIn', write: 'organiser' }, ratingsMaster: { read: 'signedIn', write: 'organiser' }, playerAdmin: { read: 'signedIn', write: 'organiser' }
};
export const SERVER_FIELDS = ['role', 'coins', 'xp', 'level', 'rating'];
const fail = (message, code = 'bad-request') => Object.assign(new Error(message), { code });

// Who is asking: { uid, roles, kocTeamId, anonymous }. Returns the cleaned path or throws.
export function checkKocRead(path, who) {
  const clean = String(path ?? '').replace(/^\/+/, '');
  if (!PATH.test(clean) && !/^(koc_s3|KOC2DB|KOC2DBPONEW)(\/|$)/.test(clean)) throw fail('That is not a readable KOC path.');
  const [root, owner] = clean.split('/'), rule = ACCOUNT_ROOTS[root];
  if (!rule) return clean;
  if (!who?.uid) throw fail('Sign in first.', 'permission-denied');
  if (rule.read === 'owner' && (who.anonymous || !(owner && owner === who.uid)) && !canOrganise(who.roles ?? [], 'koc')) throw fail('You may only read your own account.', 'permission-denied');
  return clean;
}

// The static part of a write check (paths, roles). Returns the cleaned operations [{ path, value }]; the handler then calls checkOwnership for
// account and player records, which needs their current values.
export function checkKocOps(ops, who = {}) {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) throw fail(`Send between 1 and ${MAX_OPS} changes.`);
  const roles = who.roles ?? [], organiser = canOrganise(roles, 'koc'), captain = roles.includes('captain'), real = !!who.uid && !who.anonymous;
  const denied = () => fail('You may not change that.', 'permission-denied');
  let bytes = 0;
  const clean = ops.map(op => {
    const path = typeof op?.path === 'string' ? op.path.replace(/^\/+/, '') : '';
    const parts = path.split('/');
    if (!PATH.test(path) || parts.includes('__proto__')) throw fail('That is not a writable KOC path.');
    const [root, second] = parts;
    if (!organiser) {
      if (root === 'koc_s3') { if (!(captain && who.kocTeamId && CAPTAIN_ROOTS.has(second) && parts[3] === who.kocTeamId)) throw denied(); }
      else {
        const rule = ACCOUNT_ROOTS[root].write;
        if (!real || rule === 'organiser' || (rule === 'owner' && parts.length < 2)) throw denied();
      }
    }
    const value = op.value === undefined ? null : op.value;
    bytes += JSON.stringify(value).length; return { path, value };
  });
  if (bytes > MAX_BYTES) throw fail('That change is too large.');
  return clean;
}

// Owner-only records (masterPprcUsers/<uid>, players/<id>): `current(path)` reads the stored node. A person may create or change a record only if
// it is theirs, and never the fields the server owns. Throws permission-denied; resolves when fine.
export async function checkOwnership(ops, who, current) {
  if (canOrganise(who.roles ?? [], 'koc')) return;
  const denied = reason => fail(reason, 'permission-denied');
  for (const { path, value } of ops) {
    const parts = path.split('/'), [root, id] = parts;
    if (root !== 'masterPprcUsers' && root !== 'players') continue;
    const stored = await current(`${root}/${id}`);
    if (root === 'masterPprcUsers' && id !== who.uid) throw denied('You may only change your own account.');
    if (root === 'players' && stored && stored.ownerUid !== who.uid) throw denied('That player belongs to someone else.');
    const field = parts[2];
    if (parts.length === 2) {                                          // the whole record
      if (root === 'players' && value && value.ownerUid !== who.uid) throw denied('A new player must be owned by you.');
      for (const f of SERVER_FIELDS) {
        const before = stored?.[f], after = value?.[f];
        if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null) && !(f === 'role' && !stored && after === 'user')) throw denied(`“${f}” is set by the server.`);
      }
      if (value === null && root === 'masterPprcUsers') throw denied('An account cannot be deleted here.');
    } else if (SERVER_FIELDS.includes(field) || (root === 'players' && field === 'ownerUid')) throw denied(`“${field}” is set by the server.`);
  }
}

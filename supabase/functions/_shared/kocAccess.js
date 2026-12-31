// Who may write what in KOC's current season (koc_s3). Firebase let any signed-in visitor write anywhere; here:
//   admin, organiser:koc  everything in the season
//   captain               only their own team's lineup submissions (lineupSubmissions/<schedule>/<team>, lineupSubmissionMeta/<schedule>/<team>);
//                         the team is app_metadata.koc_team_id, set when the KOC accounts move. A captain without one (a TRIACE captain) writes nothing.
//   everyone else         nothing (a visitor's anonymous sign-in included)
// Older seasons (KOC2DB, KOC2DBPONEW) are read-only, as in the Firebase rules.
import { canOrganise } from '@pprc/core/roles.js';
export const MAX_OPS = 50, MAX_BYTES = 200_000;
const CAPTAIN_ROOTS = new Set(['lineupSubmissions', 'lineupSubmissionMeta']);
const PATH = /^koc_s3(\/[A-Za-z0-9_.:@-]{1,128}){1,12}$/;
const fail = message => { const error = new Error(message); error.code = 'bad-request'; throw error; };

// Returns the cleaned operations [{ path, value }] or throws; `roles` are the caller's roles.
export function checkKocOps(ops, roles = [], kocTeamId = null) {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) fail(`Send between 1 and ${MAX_OPS} changes.`);
  const organiser = canOrganise(roles, 'koc'), captain = roles.includes('captain');
  let bytes = 0;
  const clean = ops.map(op => {
    const path = typeof op?.path === 'string' ? op.path.replace(/^\/+/, '') : '';
    if (!PATH.test(path) || path.split('/').includes('__proto__')) fail('That is not a writable KOC path.');
    const [, root] = path.split('/');
    if (!organiser && !(captain && kocTeamId && CAPTAIN_ROOTS.has(root) && path.split('/')[3] === kocTeamId)) throw Object.assign(new Error('You may not change that.'), { code: 'permission-denied' });
    const value = op.value === undefined ? null : op.value;
    bytes += JSON.stringify(value).length; return { path, value };
  });
  if (bytes > MAX_BYTES) fail('That change is too large.');
  return clean;
}

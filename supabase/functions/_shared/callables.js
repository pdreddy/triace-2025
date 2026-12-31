// Phase C of docs/SUPABASE_APP.md: the Cloud Functions that are "check who is calling, apply one pure operation to the tournament state".
// Each entry says who may call it, which operation it applies and which arguments the operation takes, exactly as functions/index.js does
// (tests/unit/callables.test.js reads that file and fails if the two disagree). The operations are the ones in @traice/core, unchanged.
import { syncGroupRosterNames } from '@traice/core/leagueGroups.js';
import { applyCreatePost, applyExpressInterest, applyClosePost, applyMarkPicked, applyReopenPost } from '@traice/core/partners.js';
import { applyEarlyBird, applyConfiguration, applyRecalculation, applyLeagueRules, applyCalendar, ValidationError } from '@traice/core/tournament.js';
import * as league from '@traice/core/league.js';
import { mutateState } from '@pprc/state/mutate.js';

export const ROOT_KEY = 'traice2_0';
// auth: 'user' = any signed-in person (as in Firebase, a visitor's anonymous sign-in counts), 'admin' = administrators only.
// args: what follows `state` in the operation's call. data = the request body, uid = the caller, admin = is the caller an administrator, now = the request time, id = a fresh id.
const op = (auth, apply, args = ['data']) => ({ auth, apply, args });
export const CALLABLES = {
  saveConfiguration: op('admin', applyConfiguration),
  recalculateTiers: op('admin', applyRecalculation, []),
  generateFixtures: op('admin', league.applyGenerateFixtures),
  submitResult: op('user', league.applySubmitResult, ['data', 'uid', 'admin', 'now']),
  reviewResult: op('admin', league.applyReviewResult),
  generatePlayoffs: op('admin', league.applyGeneratePlayoffs),
  createPartnerPost: op('user', applyCreatePost, ['data', 'uid', 'now', 'id']),
  expressInterest: op('user', applyExpressInterest, ['data', 'uid', 'now', 'id']),
  closePartnerPost: op('user', applyClosePost, ['data', 'uid', 'admin']),
  markPartnerPicked: op('user', applyMarkPicked, ['data', 'uid', 'admin']),
  reopenPartnerPost: op('user', applyReopenPost, ['data', 'uid', 'admin']),
  saveEarlyBird: op('admin', applyEarlyBird),
  saveCalendar: op('admin', applyCalendar),
  autoSchedule: op('admin', league.applyAutoSchedule),
  addBufferWeeks: op('admin', league.applyAddBuffer),
  saveLeagueRules: op('admin', applyLeagueRules),
  manageSeason: op('admin', league.applyManageSeason),
  setSchedule: op('admin', league.applySetSchedule),
  moveFixture: op('admin', league.applyMoveFixture),
  issueChallenge: op('user', league.applyIssueChallenge, ['data', 'uid', 'admin']),
  updateTeam: op('user', league.applyUpdateTeam, ['data', 'uid', 'admin']),
  linkPprc: op('user', league.applyLinkPprc, ['data', 'admin'])
};

// The same codes the Firebase callables throw, so the app's error handling does not change.
export class CallableError extends Error { constructor(code, message) { super(message); this.name = 'CallableError'; this.code = code; } }
export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20);

// The Edge counterpart of functions/index.js mutate(): one operation on one document, retried on a competing save, errors in the callable codes.
// `operation(state, { now })` returns { state, result }. The tournament document also gets the roster-name sync on every save, as in Firebase.
export async function mutate(store, key, operation, { now = Date.now } = {}) {
  try {
    const out = await mutateState(store, key, (state, ctx) => { const result = operation(state, ctx); if (key === ROOT_KEY) syncGroupRosterNames(result.state); return result; }, { now });
    return out.result;
  } catch (error) {
    if (error instanceof CallableError) throw error;
    if (error instanceof ValidationError || error?.name === 'ValidationError') throw new CallableError('failed-precondition', error.message);
    if (error?.name === 'StateConflict') throw new CallableError('aborted', 'The update could not complete. Please retry.');
    console.error('Tournament update failed', { name: error?.name });
    throw new CallableError('internal', 'Could not save the update. Please retry.');
  }
}

// What one entry of CALLABLES does with a request: build the arguments, apply the operation.
export const runSimple = (entry, { data, caller, id }) => (state, ctx) =>
  entry.apply(state, ...entry.args.map(arg => (arg === 'now' ? ctx.now : { data, uid: caller.uid, admin: caller.admin === true, id }[arg])));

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
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20);

// caller = { uid, admin } as established by the sign-in layer (phase D); uid is null for someone not signed in.
export async function runCallable(name, data, caller, store, { now = Date.now, id = newId } = {}) {
  const entry = CALLABLES[Object.hasOwn(CALLABLES, name) ? name : ''];
  if (!entry) throw new CallableError('not-found', `Unknown function: ${name}`);
  if (!caller?.uid) throw new CallableError('unauthenticated', 'Sign in to continue.');
  if (entry.auth === 'admin' && caller.admin !== true) throw new CallableError('permission-denied', 'Administrator access is required.');
  const known = { data, uid: caller.uid, admin: caller.admin === true, id: entry.args.includes('id') ? id() : undefined };
  try {
    const out = await mutateState(store, ROOT_KEY, (state, ctx) => {
      const result = entry.apply(state, ...entry.args.map(arg => (arg === 'now' ? ctx.now : known[arg])));
      syncGroupRosterNames(result.state);
      return result;
    }, { now });
    return out.result;
  } catch (error) {
    if (error instanceof CallableError) throw error;
    if (error instanceof ValidationError || error?.name === 'ValidationError') throw new CallableError('failed-precondition', error.message);
    if (error?.name === 'StateConflict') throw new CallableError('aborted', 'The update could not complete. Please retry.');
    console.error('Tournament update failed', { name: error?.name });
    throw new CallableError('internal', 'Could not save the update. Please retry.');
  }
}

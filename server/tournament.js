import { randomInt } from 'node:crypto';
import * as tournament from '@traice/core/tournament.js';
import * as league from '@traice/core/league.js';
import * as partners from '@traice/core/partners.js';
import { validateLegacySeason } from '@traice/core/legacy.js';
import { captainUid, loginNames, usernameAttempt } from '@traice/core/captainLogin.js';
import { document, save, backup } from './database.js';
import { fail, id, setAccount } from './auth.js';

const adminActions = new Map([
  ['/configuration', tournament.applyConfiguration],
  ['/calendar', tournament.applyCalendar],
  ['/early-bird', tournament.applyEarlyBird],
  ['/league-rules', tournament.applyLeagueRules],
  ['/recalculate', (state) => tournament.applyRecalculation(state)],
  ['/generate-fixtures', league.applyGenerateFixtures],
  ['/generate-playoffs', league.applyGeneratePlayoffs],
  ['/set-schedule', league.applySetSchedule],
  ['/move-fixture', league.applyMoveFixture],
  ['/auto-schedule', league.applyAutoSchedule],
  ['/add-buffer', league.applyAddBuffer],
  ['/season', league.applyManageSeason],
  ['/review-result', league.applyReviewResult],
  [
    '/import-season1',
    (state, { season }) => {
      validateLegacySeason(season);
      return { state: { ...state, season1: season }, result: { path: 'traice2_0/season1' } };
    },
  ],
]);

// Ownership and result approval rules stay in the domain packages. Roles and
// account IDs always come from the session, never from the request body.
const memberActions = new Map([
  ['/issue-challenge', league.applyIssueChallenge],
  ['/update-team', league.applyUpdateTeam],
  ['/submit-result', league.applySubmitResult],
  ['/withdraw-team', league.applyWithdrawTeam],
  ['/link-pprc', (s, p, uid, admin) => league.applyLinkPprc(s, p, admin)],
  ['/partner-post', (s, p, uid) => partners.applyCreatePost(s, p, uid, Date.now(), id())],
  ['/partner-interest', (s, p, uid) => partners.applyExpressInterest(s, p, uid, Date.now(), id())],
  ['/partner-picked', partners.applyMarkPicked],
  ['/partner-close', partners.applyClosePost],
  ['/partner-reopen', partners.applyReopenPost],
]);

async function captain(db, state, payload, session, reset) {
  const record = reset ? state.registrations?.[payload.teamId] : payload;
  if (!record?.teamId) fail(400, 'Choose an existing team.');
  const names = loginNames(record),
    uid = captainUid(record.teamId);
  const { rows } = await db.query("select username,uid from club_private.accounts where role='captain'");
  const taken = new Set(rows.map((a) => a.username));
  let attempt = 0;
  while (taken.has(usernameAttempt(names, attempt))) attempt++;
  const username = rows.find((a) => a.uid === uid)?.username || usernameAttempt(names, attempt);
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const password = Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join('');
  const result = reset
    ? league.applySetCaptainLogin(state, { teamId: record.teamId, uid, username })
    : tournament.applyRegistration(state, payload, session.uid, Date.now(), { uid, username });
  if (reset || result.result.created) {
    await setAccount(db, uid, 'captain', username, password);
    result.result = reset
      ? { teamId: record.teamId, username, password }
      : { ...result.result, login: { username, password } };
  }
  return result;
}

export async function writeTournament(db, endpoint, payload, session) {
  if (!session) fail(401, 'Open the page and sign in again.');
  if (!session.admin && !memberActions.has(endpoint) && endpoint !== '/register')
    fail(403, 'Administrator access is required.');
  const state = await document(db, 'traice2_0', true);
  if (endpoint === '/backup-now')
    return { ...(await backup(db)), teams: Object.keys(state.registrations || {}).length };
  let outcome;
  if (endpoint === '/register' || endpoint === '/reset-captain-login') {
    outcome = await captain(db, state, payload, session, endpoint !== '/register');
  } else if (adminActions.has(endpoint)) {
    outcome = adminActions.get(endpoint)(state, payload);
  } else if (memberActions.has(endpoint)) {
    outcome = memberActions.get(endpoint)(state, payload, session.uid, session.admin);
  } else fail(404, 'Unknown action.');
  if (endpoint === '/withdraw-team') {
    const uid = captainUid(outcome.result.teamId);
    await db.query('delete from club_private.sessions where uid=$1', [uid]);
    await db.query("delete from club_private.accounts where uid=$1 and role='captain'", [uid]);
  }
  await save(db, 'traice2_0', outcome.state);
  return outcome.result;
}

// KOC's coins, XP and predictions, and the two things its Cloud Functions did on a database change, as pure functions (no database, no clock of
// their own) so the server and the tests run the same code. Ported from koc/functions/index.js; the rules are unchanged:
//   placeBet     spend `stake` coins (min 10) on one team of a fixture that has not started; pays 2x; one open bet per fixture per person
//   settle       when a match has a decided approved result, every open bet on that fixture is paid once (+25 XP; a new level pays level*50 coins)
//   lineupPlan   a team's locked lineup is checked against its roster; when both teams of a fixture have a valid locked lineup they are revealed
// The economy is one document: { users: { uid: { coins, xp, level, updatedAt } }, transactions: { uid: [...] }, predictions: { uid: { id: {...} } } }.
export const MIN_STAKE = 10, MAX_TRANSACTIONS = 200;
export const emptyEconomy = () => ({ users: {}, transactions: {}, predictions: {} });
export const levelForXp = xp => Math.floor(Math.sqrt(Math.max(0, xp || 0) / 100)) + 1;
const fail = (code, message) => { const error = new Error(message); error.code = code; throw error; };

function credit(state, uid, kind, amount, reason, now, extra = {}) {
  const user = state.users[uid] ||= { coins: 0, xp: 0, level: 1, updatedAt: now };
  (state.transactions[uid] ||= []).push({ type: kind, amount, reason, ...extra, at: now });
  if (state.transactions[uid].length > MAX_TRANSACTIONS) state.transactions[uid].splice(0, state.transactions[uid].length - MAX_TRANSACTIONS);
  user.updatedAt = now; return user;
}
function creditCoins(state, uid, amount, reason, now, extra) { const amt = Math.round(Number(amount) || 0); if (!uid || amt <= 0) return; credit(state, uid, 'credit', amt, reason, now, extra).coins += amt; }
function creditXp(state, uid, amount, reason, now) {
  const amt = Math.round(Number(amount) || 0); if (!uid || amt <= 0) return;
  const user = credit(state, uid, 'xp', amt, reason, now), before = user.xp; user.xp += amt;
  const level = levelForXp(user.xp); user.level = level;
  if (level > levelForXp(before)) creditCoins(state, uid, level * 50, `Reached level ${level}`, now, { kind: 'levelup' });
}

// A fixture's start as a timestamp; no time means the end of that day; null when there is no date.
export function parseFixtureStart(date, time) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const t = /^(\d{1,2}):(\d{2})\s*([ap]m)?$/i.exec(String(time || '').trim());
  if (!t) return new Date(y, m - 1, d, 23, 59, 59).getTime();
  let hh = Number(t[1]); const ap = (t[3] || '').toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12; if (ap === 'am' && hh === 12) hh = 0;
  return new Date(y, m - 1, d, hh, Number(t[2]), 0).getTime();
}

export function applyPlaceBet(current, { uid, scheduleId, pickTeamId, stake, ownerName }, { fixture, teams }, now, rand = () => Math.random().toString(36).slice(2, 5).toUpperCase()) {
  const state = structuredClone(current ?? emptyEconomy()); state.users ||= {}; state.transactions ||= {}; state.predictions ||= {};
  scheduleId = String(scheduleId || '').trim(); pickTeamId = String(pickTeamId || '').trim(); stake = Math.round(Number(stake) || 0);
  if (!scheduleId || !pickTeamId) fail('invalid-argument', 'Pick a team.');
  if (stake < MIN_STAKE) fail('invalid-argument', `Minimum stake is ${MIN_STAKE} coins.`);
  if (!fixture?.team1Id || !fixture?.team2Id) fail('not-found', 'Fixture not found.');
  if (pickTeamId !== fixture.team1Id && pickTeamId !== fixture.team2Id) fail('invalid-argument', 'Pick one of the two teams.');
  const start = parseFixtureStart(fixture.date, fixture.time);
  if (start && now >= start) fail('failed-precondition', 'Betting is closed — the match has started.');
  if (Object.values(state.predictions[uid] || {}).some(p => p?.status === 'open' && String(p.scheduleId) === scheduleId)) fail('already-exists', 'You already have an open bet on this fixture.');
  const user = state.users[uid] ||= { coins: 0, xp: 0, level: 1, updatedAt: now };
  if ((Number(user.coins) || 0) < stake) fail('failed-precondition', 'Not enough coins.');
  user.coins -= stake; credit(state, uid, 'debit', stake, 'Prediction stake', now);
  const id = `PR-${now.toString(36).toUpperCase()}-${rand()}`, name = teamId => teams?.[teamId]?.name || '';
  const record = { id, ownerName: String(ownerName || '') || 'KOC Player', scheduleId, round: fixture.round || '', fixtureDate: fixture.date || '', fixtureTime: fixture.time || '',
    t1Id: fixture.team1Id, t1Name: name(fixture.team1Id), t2Id: fixture.team2Id, t2Name: name(fixture.team2Id), pickTeamId, pickName: name(pickTeamId), stake, payout: stake * 2, status: 'open', at: now };
  (state.predictions[uid] ||= {})[id] = record;
  return { state, result: { ok: true, id, stake, payout: stake * 2 } };
}

const APPROVED = new Set(['APPROVED', 'ADMIN_APPROVED', 'approved', 'admin_approved', undefined, null, '']);
export const isApprovedMatch = match => !!match && APPROVED.has(match.status);
function lineWinnerSide(line, match = {}) {
  const a = Number(line?.setWins?.team1), b = Number(line?.setWins?.team2);
  if (a > b) return 1; if (b > a) return 2;
  if (line?.winner && match.t1 && line.winner === match.t1) return 1;
  if (line?.winner && match.t2 && line.winner === match.t2) return 2;
  const g1 = Number(line?.g1) || 0, g2 = Number(line?.g2) || 0;
  return g1 > g2 ? 1 : g2 > g1 ? 2 : null;
}
export function matchWinnerTeamId(match) {
  if (!match) return null;
  let s1 = 0, s2 = 0;
  for (const line of match.lines || []) { const w = lineWinnerSide(line, match); if (w === 1) s1++; else if (w === 2) s2++; }
  return s1 === s2 ? null : s1 > s2 ? match.t1Id : match.t2Id;
}
const predictionMatches = (p, match, matchId) => {
  const sId = match.scheduleId || match.matchScheduleId || matchId;
  if (p.scheduleId && sId && String(p.scheduleId) === String(sId)) return true;
  return (match.t1Id === p.t1Id && match.t2Id === p.t2Id) || (match.t1Id === p.t2Id && match.t2Id === p.t1Id);
};
// Pays every open bet on this match once. Returns the new state and how many were settled (0: nothing to save).
export function applySettle(current, matchId, match, now) {
  const state = structuredClone(current ?? emptyEconomy()); state.users ||= {}; state.transactions ||= {}; state.predictions ||= {};
  const winner = isApprovedMatch(match) ? matchWinnerTeamId(match) : null; let settled = 0;
  if (!winner) return { state, settled };
  for (const [uid, preds] of Object.entries(state.predictions)) for (const pred of Object.values(preds || {})) {
    if (pred?.status !== 'open' || !predictionMatches(pred, match, matchId)) continue;
    const won = winner === pred.pickTeamId; Object.assign(pred, { status: won ? 'won' : 'lost', winnerTeamId: winner, resolvedAt: now, settledBy: 'server' }); settled++;
    if (won) { creditCoins(state, uid, pred.payout, `Prediction won: ${pred.pickName || ''}`, now, { predictionId: pred.id }); creditXp(state, uid, 25, 'Prediction won', now); }
  }
  return { state, settled };
}

/* ── lineups ─────────────────────────────────────────────────────────── */
const lineupOf = submission => (Array.isArray(submission?.lineup) ? submission.lineup : []);
const rosterNames = team => new Set(Object.values(team?.players || {}).map(p => String(p?.name || '').trim().toLowerCase()).filter(Boolean));
export function validateLockedSubmission({ submission, team, teamId, scheduleId, fixture }) {
  const errors = [];
  if (submission?.scheduleId && String(submission.scheduleId) !== String(scheduleId)) errors.push('Submission scheduleId does not match path scheduleId');
  if (submission?.teamId && String(submission.teamId) !== String(teamId)) errors.push('Submission teamId does not match path teamId');
  if (![fixture.team1Id, fixture.team2Id].includes(teamId)) errors.push('Team is not part of this scheduled match');
  const lineup = lineupOf(submission), by = label => lineup.filter(l => l?.label === label);
  const [s1, d1, d2] = [by('S1'), by('D1'), by('D2')];
  if (s1.length !== 1 || d1.length !== 1 || d2.length !== 1) errors.push('Lineup must include S1, D1, and D2 lines');
  const names = [s1[0]?.players?.[0], ...(d1[0]?.players || []), ...(d2[0]?.players || [])].map(n => String(n || '').trim()).filter(Boolean);
  if (names.length !== 5) errors.push('Lineup must include exactly 5 selected player slots');
  const lower = names.map(n => n.toLowerCase());
  if (new Set(lower).size !== lower.length) errors.push('A player cannot be selected in more than one lineup slot');
  const roster = rosterNames(team); for (const n of names) if (!roster.has(n.toLowerCase())) errors.push(`${n} is not on the submitting team roster`);
  if ((d1[0]?.players || []).length !== 2) errors.push('D1 must have exactly two players');
  if ((d2[0]?.players || []).length !== 2) errors.push('D2 must have exactly two players');
  return [...new Set(errors)];
}

// What to write after a team's lineup submission changed: its public summary, then validation and, once both teams are locked and valid, the reveal.
// `after` is the submission (null when deleted); `read` is { fixture, teams, submissions } for that schedule. Returns kocWrite-style changes.
export function lineupPlan({ scheduleId, teamId, after, read, now, id = () => Math.random().toString(36).slice(2, 10) }) {
  const root = 'koc_s3', ops = [], meta = `${root}/lineupSubmissionMeta/${scheduleId}/${teamId}`, sub = t => `${root}/lineupSubmissions/${scheduleId}/${t}`;
  if (!after) return [{ path: meta, value: null }];
  const audit = (actionType, metadata) => ({ path: `${root}/auditLogs/-${now.toString(36)}${id()}`, value: { actionId: `${now}-${id()}`, actionType, performedByUserId: 'server', performedByName: 'Lineup Reveal', performedByRole: 'server',
    targetType: 'lineup', targetId: `${scheduleId}:${teamId}`, oldValue: null, newValue: { scheduleId, teamId, actionTimestamp: now, ...metadata }, timestamp: now, ipAddress: 'server' } });
  const keep = ['opponentTeamId', 'submissionStatus', 'submittedAt', 'lockedAt', 'unlockedAt', 'unlockedBy', 'unlockReason', 'whatsappSharedAt', 'convertedToScoreAt', 'scoreSavedAt', 'scoreSavedBy', 'lastUpdatedAt', 'version', 'revealedAt', 'revealId'];
  const safe = { scheduleId, teamId, whatsappShared: !!after.whatsappShared, validationErrors: Array.isArray(after.validationErrors) ? after.validationErrors : [] };
  for (const k of keep) safe[k] = after[k] ?? (k === 'opponentTeamId' ? '' : null);
  ops.push({ path: meta, value: safe });
  if (!after.lockedAt || after.unlockedAt) return ops;
  const { fixture, teams = {}, submissions = {} } = read;
  if (!fixture?.team1Id || !fixture?.team2Id) return ops;
  const invalid = (t, errors) => ['lineupSubmissions', 'lineupSubmissionMeta'].flatMap(root2 => [['submissionStatus', 'validation_failed'], ['validationErrors', errors], ['lockedAt', null], ['lastUpdatedAt', now]]
    .map(([k, v]) => ({ path: `${root}/${root2}/${scheduleId}/${t}/${k}`, value: v })));
  const own = validateLockedSubmission({ submission: after, team: teams[teamId], teamId, scheduleId, fixture });
  if (own.length) return [...ops, ...invalid(teamId, own), audit('Lineup Validation Failed', { validationErrors: own })];
  const [t1, t2] = [fixture.team1Id, fixture.team2Id], [s1, s2] = [submissions[t1], submissions[t2]];
  if (!s1?.lockedAt || !s2?.lockedAt || s1.unlockedAt || s2.unlockedAt) return ops;
  const e1 = validateLockedSubmission({ submission: s1, team: teams[t1], teamId: t1, scheduleId, fixture }), e2 = validateLockedSubmission({ submission: s2, team: teams[t2], teamId: t2, scheduleId, fixture });
  if (e1.length || e2.length) return [...ops, ...(e1.length ? invalid(t1, e1) : []), ...(e2.length ? invalid(t2, e2) : []), audit('Lineup Validation Failed', { validationErrors: [...e1, ...e2] })];
  if (s1.revealId || s2.revealId) return ops;
  const revealId = `${scheduleId}-R${now}`;
  ops.push({ path: `${root}/revealedLineups/${revealId}`, value: { revealId, scheduleId, revealCode: revealId, team1Id: t1, team2Id: t2, revealedAt: now, lineups: { [t1]: lineupOf(s1), [t2]: lineupOf(s2) } } });
  for (const t of [t1, t2]) for (const kind of ['lineupSubmissions', 'lineupSubmissionMeta']) for (const [k, v] of [['revealedAt', now], ['revealId', revealId], ['submissionStatus', 'revealed'], ['lastUpdatedAt', now]]) ops.push({ path: `${root}/${kind}/${scheduleId}/${t}/${k}`, value: v });
  ops.push(audit('Lineups Revealed', { revealId, revealedAt: now }));
  return ops;
}

/* ── more wallet actions (were client-side in koc/src/services) ──────────── */
const fresh = current => { const s = structuredClone(current ?? emptyEconomy()); s.users ||= {}; s.transactions ||= {}; s.predictions ||= {}; s.redemptions ||= {}; return s; };
const account = (state, uid, now) => (state.users[uid] ||= { coins: 0, xp: 0, level: 1, updatedAt: now });
const spend = (state, uid, amount, reason, now, extra) => {
  const user = account(state, uid, now); if ((Number(user.coins) || 0) < amount) fail('failed-precondition', 'Not enough coins.');
  user.coins -= amount; credit(state, uid, 'debit', amount, reason, now, extra);
};
const lockedFor = (prediction, now) => { const start = parseFixtureStart(prediction.fixtureDate, prediction.fixtureTime); return !!start && now >= start; };
const openBet = (state, uid, id, now) => {
  const p = state.predictions[uid]?.[id]; if (!p) fail('not-found', 'Bet not found.');
  if (p.status !== 'open') fail('failed-precondition', 'This bet is already settled.');
  if (lockedFor(p, now)) fail('failed-precondition', 'The match has started — bets are locked.'); return p;
};

export function applyIncreaseBet(current, { uid, predictionId, add }, now) {
  const state = fresh(current), amt = Math.round(Number(add) || 0); if (amt <= 0) fail('invalid-argument', 'Enter coins to add.');
  const p = openBet(state, uid, predictionId, now); spend(state, uid, amt, 'Increase bet stake', now, { predictionId });
  p.stake = (Number(p.stake) || 0) + amt; p.payout = p.stake * 2; p.updatedAt = now; return { state, result: { stake: p.stake } };
}
export function applyChangePick(current, { uid, predictionId, pickTeamId }, now) {
  const state = fresh(current), p = openBet(state, uid, predictionId, now);
  if (pickTeamId !== p.t1Id && pickTeamId !== p.t2Id) fail('invalid-argument', 'Pick one of the two teams.');
  p.pickTeamId = pickTeamId; p.pickName = pickTeamId === p.t1Id ? p.t1Name : p.t2Name; p.updatedAt = now; return { state, result: { pickName: p.pickName } };
}
const DAY_MS = 86_400_000;
export function applyDaily(current, { uid }, now) {
  const state = fresh(current), user = account(state, uid, now);
  if (user.lastBonusAt && now - user.lastBonusAt < DAY_MS) return { state, result: { claimed: false } };
  user.lastBonusAt = now; creditCoins(state, uid, 50, 'Daily check-in', now, { kind: 'daily' }); creditXp(state, uid, 10, 'Daily check-in', now);
  return { state, result: { claimed: true, coins: 50, xp: 10 } };
}

// The prices live here, on the server: a screen cannot change what a reward costs.
export const REWARDS = { 'xp-boost': { name: 'XP Boost', cost: 200, kind: 'xp', xp: 150 }, 'profile-frame-gold': { name: 'Gold Profile Frame', cost: 500, kind: 'cosmetic' },
  'name-highlight': { name: 'Name Highlight', cost: 400, kind: 'cosmetic' }, 'badge-supporter': { name: 'Supporter Badge', cost: 300, kind: 'badge', badgeId: 'supporter' }, 'mystery-box': { name: 'Mystery Box', cost: 250, kind: 'mystery' } };
export function applyRedeem(current, { uid, rewardId }, now, roll = () => Math.floor(Math.random() * 251)) {
  const state = fresh(current), reward = Object.hasOwn(REWARDS, rewardId) ? REWARDS[rewardId] : null; if (!reward) fail('invalid-argument', 'Unknown reward.');
  spend(state, uid, reward.cost, `Redeemed: ${reward.name}`, now, { rewardId }); const outcome = { effect: reward.kind };
  if (reward.kind === 'xp') { creditXp(state, uid, reward.xp, `Reward: ${reward.name}`, now); outcome.xp = reward.xp; }
  else if (reward.kind === 'badge') { (account(state, uid, now).badges ||= {})[reward.badgeId] = { label: reward.name, at: now }; outcome.badge = reward.badgeId; }
  else if (reward.kind === 'mystery') { const payout = 50 + roll(); creditCoins(state, uid, payout, 'Mystery box payout', now, { rewardId }); outcome.payout = payout; }
  ((state.redemptions[uid] ||= {})[`${now.toString(36)}${Object.keys(state.redemptions[uid] || {}).length}`]) = { rewardId, name: reward.name, cost: reward.cost, outcome, at: now };
  return { state, result: outcome };
}

/* ── admin: unclaim a player ──────────────────────────────────────────── */
const nameKey = name => String(name || '').toLowerCase().trim().replace(/\s+/g, ' ');
// Remove the player record, free the roster name so it can be claimed again, unlink the owning account, clear the search index entries.
// Returns kocWrite-style changes (the server applies them directly) and what was freed.
export function unclaimOps({ playerId, player, claimed, searchIndex, now, actor }) {
  const uid = player.ownerUid || player.uid || null, rosterName = player.linkedRoster?.name || player.fullName || '', ops = [];
  for (const root of ['players', 'playerClaims', 'playerAdmin']) ops.push({ path: `${root}/${playerId}`, value: null });
  if (uid) ops.push({ path: `masterPprcUsers/${uid}/playerId`, value: null }, { path: `masterPprcUsers/${uid}/profileCompleted`, value: false }, { path: `masterPprcUsers/${uid}/updatedAt`, value: now });
  for (const [key, entry] of Object.entries(claimed || {})) if (entry && (entry.playerId === playerId || (uid && entry.uid === uid) || (rosterName && nameKey(entry.name) === nameKey(rosterName)))) ops.push({ path: `claimedRosters/${key}`, value: null });
  for (const [token, entries] of Object.entries(searchIndex || {})) if (entries && Object.hasOwn(entries, playerId)) ops.push({ path: `playerSearchIndex/${token}/${playerId}`, value: null });
  ops.push({ path: `koc_s3/auditLogs/-${now.toString(36)}${playerId.slice(0, 6)}`, value: { actionType: 'AdminPlayerUnclaimed', targetType: 'player', targetId: playerId, performedByUserId: actor || 'server', performedByRole: 'organiser', newValue: { playerId, uid, freedName: rosterName }, timestamp: now } });
  return { ops, uid, freedName: rosterName };
}

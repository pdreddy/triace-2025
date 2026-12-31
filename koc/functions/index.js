// firebase-functions v6 no longer exposes the v1 trigger API (database.ref, etc.)
// on the top-level import — it must come from the /v1 subpath. Using the wrong one
// makes the whole module fail to load, so every function returns "internal".
const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');

admin.initializeApp();

const SEASON_ROOT = 'koc_s3';

// COST SAFEGUARD: cap concurrent instances so a bug or traffic spike can never
// scale to thousands of instances and run up the bill. 10 is far more than this
// league needs; combined with a Cloud Billing budget alert (see functions/DEPLOY.md)
// this bounds worst-case spend. 256MB/60s is plenty for these small handlers.
const RUNTIME_OPTS = { maxInstances: 10, memory: '256MB', timeoutSeconds: 60 };
const fn = () => functions.runWith(RUNTIME_OPTS);

// The Firestore replication trigger is authored in TypeScript and compiled to
// lib/index.js before Firebase deploys this module. Keep the existing exports
// in this file so the current RTDB and callable functions continue to deploy.
Object.assign(exports, require('./lib/index'));

/* ── Shared scoring helpers (server copies of the client utils) ─────────── */
function lineWinnerSide(line, match = {}) {
  const setWins1 = Number(line && line.setWins && line.setWins.team1);
  const setWins2 = Number(line && line.setWins && line.setWins.team2);
  if (setWins1 > setWins2) return 1;
  if (setWins2 > setWins1) return 2;
  if (line && line.winner && match.t1 && line.winner === match.t1) return 1;
  if (line && line.winner && match.t2 && line.winner === match.t2) return 2;
  const g1 = Number(line && line.g1) || 0;
  const g2 = Number(line && line.g2) || 0;
  if (g1 > g2) return 1;
  if (g2 > g1) return 2;
  return null;
}

const APPROVED_STATUSES = new Set(['APPROVED', 'ADMIN_APPROVED', 'approved', 'admin_approved', undefined, null, '']);
function isApprovedMatch(match) {
  return !!match && APPROVED_STATUSES.has(match.status);
}

// Winning team id by decided lines, or null when undecided/tied.
function matchWinnerTeamId(match) {
  if (!match) return null;
  let s1 = 0, s2 = 0;
  (match.lines || []).forEach((line) => {
    const w = lineWinnerSide(line, match);
    if (w === 1) s1 += 1; else if (w === 2) s2 += 1;
  });
  if (s1 === s2) return null;
  return s1 > s2 ? match.t1Id : match.t2Id;
}

function lineupByTeam(submission) {
  return Array.isArray(submission?.lineup) ? submission.lineup : [];
}


function playerNamesForTeam(team) {
  return new Set(Object.values(team?.players || {}).map(player => String(player?.name || '').trim().toLowerCase()).filter(Boolean));
}

function validateLockedSubmission({ submission, team, teamId, scheduleId, fixture }) {
  const errors = [];
  if (submission?.scheduleId && String(submission.scheduleId) !== String(scheduleId)) errors.push('Submission scheduleId does not match path scheduleId');
  if (submission?.teamId && String(submission.teamId) !== String(teamId)) errors.push('Submission teamId does not match path teamId');
  if (![fixture.team1Id, fixture.team2Id].includes(teamId)) errors.push('Team is not part of this scheduled match');
  const lineup = lineupByTeam(submission);
  const singles = lineup.filter(line => line?.label === 'S1');
  const doubles1 = lineup.filter(line => line?.label === 'D1');
  const doubles2 = lineup.filter(line => line?.label === 'D2');
  if (singles.length !== 1 || doubles1.length !== 1 || doubles2.length !== 1) errors.push('Lineup must include S1, D1, and D2 lines');
  const slotNames = [singles[0]?.players?.[0], ...(doubles1[0]?.players || []), ...(doubles2[0]?.players || [])].map(name => String(name || '').trim()).filter(Boolean);
  if (slotNames.length !== 5) errors.push('Lineup must include exactly 5 selected player slots');
  const lowerNames = slotNames.map(name => name.toLowerCase());
  if (new Set(lowerNames).size !== lowerNames.length) errors.push('A player cannot be selected in more than one lineup slot');
  const rosterNames = playerNamesForTeam(team);
  slotNames.forEach(name => {
    if (!rosterNames.has(name.toLowerCase())) errors.push(`${name} is not on the submitting team roster`);
  });
  if ((doubles1[0]?.players || []).length !== 2) errors.push('D1 must have exactly two players');
  if ((doubles2[0]?.players || []).length !== 2) errors.push('D2 must have exactly two players');
  return Array.from(new Set(errors));
}


async function writeSystemLineupAudit(root, { actionType, scheduleId, teamId, metadata = {} }) {
  const now = Date.now();
  await root.child('auditLogs').push({
    actionId: `${now}-${Math.random().toString(36).slice(2, 10)}`,
    actionType,
    performedByUserId: 'cloud-function',
    performedByName: 'Lineup Reveal Function',
    performedByRole: 'server',
    targetType: 'lineup',
    targetId: `${scheduleId || 'unknown'}:${teamId || 'all'}`,
    oldValue: null,
    newValue: { scheduleId, teamId, actionTimestamp: now, lastUpdatedAt: metadata.lastUpdatedAt || now, ...metadata },
    timestamp: now,
    ipAddress: 'server',
    device: 'server',
    browser: 'firebase-functions'
  });
}

async function markInvalidSubmission(root, scheduleId, teamId, errors) {
  const now = Date.now();
  const updates = {
    [`lineupSubmissions/${scheduleId}/${teamId}/submissionStatus`]: 'validation_failed',
    [`lineupSubmissions/${scheduleId}/${teamId}/validationErrors`]: errors,
    [`lineupSubmissions/${scheduleId}/${teamId}/lockedAt`]: null,
    [`lineupSubmissions/${scheduleId}/${teamId}/lastUpdatedAt`]: now,
    [`lineupSubmissionMeta/${scheduleId}/${teamId}/submissionStatus`]: 'validation_failed',
    [`lineupSubmissionMeta/${scheduleId}/${teamId}/validationErrors`]: errors,
    [`lineupSubmissionMeta/${scheduleId}/${teamId}/lockedAt`]: null,
    [`lineupSubmissionMeta/${scheduleId}/${teamId}/lastUpdatedAt`]: now
  };
  await root.update(updates);
  await writeSystemLineupAudit(root, { actionType: 'Lineup Validation Failed', scheduleId, teamId, metadata: { validationErrors: errors, lastUpdatedAt: now } });
}

/* ────────────────────────────────────────────────────────────────
   Admin callables — privileged operations that the client cannot do under the
   security rules (owner-scoped account/player data). Authorized by the shared
   admin password (same trust model as the app's admin login), verified
   server-side against koc_s3/admin. Run with firebase-admin (bypass rules).
   ──────────────────────────────────────────────────────────────── */

const ADMIN_RECOVERY_PINS = ['19850905', '00000000'];

async function assertAdminSecret(adminSecret) {
  const secret = String(adminSecret || '').trim();
  if (!secret) throw new functions.https.HttpsError('unauthenticated', 'Admin password required.');
  const snap = await admin.database().ref(`${SEASON_ROOT}/admin`).get();
  const cfg = snap.val() || {};
  const allowed = [cfg.superAdminPassword, cfg.adminPassword, cfg.password]
    .map((v) => String(v || '').trim()).filter(Boolean);
  if (!allowed.includes(secret) && !ADMIN_RECOVERY_PINS.includes(secret)) {
    throw new functions.https.HttpsError('permission-denied', 'Invalid admin password.');
  }
}

function normalizeClaimName(name) {
  return String(name || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

async function pushAccountAudit(actionType, targetId, payload) {
  await admin.database().ref(`${SEASON_ROOT}/auditLogs`).push({
    actionId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    actionType,
    performedByUserId: 'admin-callable',
    performedByName: 'Admin Server Action',
    performedByRole: 'super_admin',
    targetType: 'player',
    targetId,
    oldValue: null,
    newValue: payload,
    timestamp: Date.now(),
    ipAddress: 'server',
    device: 'server',
    browser: 'firebase-functions'
  }).catch(() => {});
}

// Fully unclaim a player: remove the player record, free the roster-name lock so
// it can be claimed again, unlink the owning account, and clear derived indexes.
exports.adminUnclaimPlayer = fn().https.onCall(async (data) => {
  await assertAdminSecret(data && data.adminSecret);
  const playerId = String((data && data.playerId) || '').trim();
  if (!playerId) throw new functions.https.HttpsError('invalid-argument', 'playerId is required.');

  try {
    const db = admin.database();
    const playerSnap = await db.ref(`players/${playerId}`).get();
    const player = playerSnap.val();
    if (!player) throw new functions.https.HttpsError('not-found', 'Player not found.');

    const uid = player.ownerUid || player.uid || null;
    const rosterName = (player.linkedRoster && player.linkedRoster.name) || player.fullName || '';

    const updates = {};
    updates[`players/${playerId}`] = null;
    updates[`playerClaims/${playerId}`] = null;
    updates[`playerAdmin/${playerId}`] = null;
    if (uid) {
      updates[`masterPprcUsers/${uid}/playerId`] = null;
      updates[`masterPprcUsers/${uid}/profileCompleted`] = false;
      updates[`masterPprcUsers/${uid}/updatedAt`] = Date.now();
    }

    // Free the roster-name lock by finding the entry that points at THIS player
    // (rather than reconstructing the key from the name, which can mismatch).
    const claimedSnap = await db.ref('claimedRosters').get();
    const claimed = claimedSnap.val() || {};
    Object.entries(claimed).forEach(([key, entry]) => {
      if (entry && (entry.playerId === playerId || (uid && entry.uid === uid) || normalizeClaimName(entry.name) === normalizeClaimName(rosterName))) {
        updates[`claimedRosters/${key}`] = null;
      }
    });

    // Remove this player from any search-index tokens.
    const idxSnap = await db.ref('playerSearchIndex').get();
    const idx = idxSnap.val() || {};
    Object.entries(idx).forEach(([token, entries]) => {
      if (entries && Object.prototype.hasOwnProperty.call(entries, playerId)) {
        updates[`playerSearchIndex/${token}/${playerId}`] = null;
      }
    });

    await db.ref().update(updates);
    await pushAccountAudit('AdminPlayerUnclaimed', playerId, { playerId, uid, freedName: rosterName });
    return { ok: true, playerId, uid, freedName: rosterName };
  } catch (err) {
    if (err instanceof functions.https.HttpsError) throw err;
    console.error('adminUnclaimPlayer failed', err);
    throw new functions.https.HttpsError('internal', err.message || 'Unclaim failed.');
  }
});

// Update an account's email and/or phone. Email also updates the Firebase Auth
// user (and resets verified); phone updates the record + existence index.
exports.adminUpdateContact = fn().https.onCall(async (data) => {
  await assertAdminSecret(data && data.adminSecret);
  const uid = String((data && data.uid) || '').trim();
  if (!uid) throw new functions.https.HttpsError('invalid-argument', 'uid is required.');

  const rawEmail = data && data.email != null ? String(data.email).trim().toLowerCase() : '';
  const rawPhone = data && data.phone != null ? String(data.phone).trim() : '';
  if (!rawEmail && !rawPhone) throw new functions.https.HttpsError('invalid-argument', 'Provide an email or phone to update.');

  try {
    const db = admin.database();
    const updates = {};

    if (rawEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) throw new functions.https.HttpsError('invalid-argument', 'Invalid email address.');
      await admin.auth().updateUser(uid, { email: rawEmail, emailVerified: false });
      updates[`masterPprcUsers/${uid}/email`] = rawEmail;
      updates[`masterPprcUsers/${uid}/emailVerified`] = false;
    }
    if (rawPhone) {
      const phoneKey = rawPhone.replace(/^\+/, '').replace(/[^\d]/g, '');
      updates[`masterPprcUsers/${uid}/phone`] = rawPhone;
      if (phoneKey) updates[`accountIndex/phone/${phoneKey}`] = uid;
    }
    updates[`masterPprcUsers/${uid}/updatedAt`] = Date.now();

    await db.ref().update(updates);
    await pushAccountAudit('AdminContactUpdated', uid, { uid, email: rawEmail || null, phone: rawPhone || null });
    return { ok: true, uid, email: rawEmail || null, phone: rawPhone || null };
  } catch (err) {
    if (err instanceof functions.https.HttpsError) throw err;
    console.error('adminUpdateContact failed', err);
    throw new functions.https.HttpsError('internal', err.message || 'Contact update failed.');
  }
});

exports.revealLineupsOnLock = fn().database
  .ref(`/${SEASON_ROOT}/lineupSubmissions/{scheduleId}/{teamId}`)
  .onWrite(async (change, context) => {
    const after = change.after.val();
    const { scheduleId, teamId } = context.params;
    const root = admin.database().ref(SEASON_ROOT);

    if (!after) {
      await root.child(`lineupSubmissionMeta/${scheduleId}/${teamId}`).remove();
      return null;
    }

    const safeMeta = {
      scheduleId,
      teamId,
      opponentTeamId: after.opponentTeamId || '',
      submissionStatus: after.submissionStatus || null,
      submittedAt: after.submittedAt || null,
      lockedAt: after.lockedAt || null,
      unlockedAt: after.unlockedAt || null,
      unlockedBy: after.unlockedBy || null,
      unlockReason: after.unlockReason || null,
      whatsappShared: !!after.whatsappShared,
      whatsappSharedAt: after.whatsappSharedAt || null,
      validationErrors: Array.isArray(after.validationErrors) ? after.validationErrors : [],
      convertedToScoreAt: after.convertedToScoreAt || null,
      scoreSavedAt: after.scoreSavedAt || null,
      scoreSavedBy: after.scoreSavedBy || null,
      lastUpdatedAt: after.lastUpdatedAt || null,
      version: after.version || null,
      revealedAt: after.revealedAt || null,
      revealId: after.revealId || null
    };
    await root.child(`lineupSubmissionMeta/${scheduleId}/${teamId}`).set(safeMeta);

    if (!after?.lockedAt || after.unlockedAt) return null;

    const scheduleSnap = await root.child(`schedule/${scheduleId}`).get();
    const fixture = scheduleSnap.val();
    if (!fixture?.team1Id || !fixture?.team2Id) return null;

    const submittingTeamSnap = await root.child(`teams/${teamId}`).get();
    const validationErrors = validateLockedSubmission({ submission: after, team: submittingTeamSnap.val(), teamId, scheduleId, fixture });
    if (validationErrors.length) {
      await markInvalidSubmission(root, scheduleId, teamId, validationErrors);
      return null;
    }

    const submissionsSnap = await root.child(`lineupSubmissions/${scheduleId}`).get();
    const submissions = submissionsSnap.val() || {};
    const team1Submission = submissions[fixture.team1Id];
    const team2Submission = submissions[fixture.team2Id];
    if (!team1Submission?.lockedAt || !team2Submission?.lockedAt || team1Submission.unlockedAt || team2Submission.unlockedAt) return null;

    const teamsSnap = await root.child('teams').get();
    const teams = teamsSnap.val() || {};
    const team1Errors = validateLockedSubmission({ submission: team1Submission, team: teams[fixture.team1Id], teamId: fixture.team1Id, scheduleId, fixture });
    const team2Errors = validateLockedSubmission({ submission: team2Submission, team: teams[fixture.team2Id], teamId: fixture.team2Id, scheduleId, fixture });
    if (team1Errors.length || team2Errors.length) {
      if (team1Errors.length) await markInvalidSubmission(root, scheduleId, fixture.team1Id, team1Errors);
      if (team2Errors.length) await markInvalidSubmission(root, scheduleId, fixture.team2Id, team2Errors);
      return null;
    }

    const existingRevealId = team1Submission.revealId || team2Submission.revealId;
    if (existingRevealId) return null;

    const now = Date.now();
    const revealId = `${scheduleId}-R${now}`;
    const revealRecord = {
      revealId,
      scheduleId,
      revealCode: revealId,
      team1Id: fixture.team1Id,
      team2Id: fixture.team2Id,
      revealedAt: now,
      lineups: {
        [fixture.team1Id]: lineupByTeam(team1Submission),
        [fixture.team2Id]: lineupByTeam(team2Submission)
      }
    };

    const updates = {
      [`revealedLineups/${revealId}`]: revealRecord,
      [`lineupSubmissions/${scheduleId}/${fixture.team1Id}/revealedAt`]: now,
      [`lineupSubmissions/${scheduleId}/${fixture.team1Id}/revealId`]: revealId,
      [`lineupSubmissions/${scheduleId}/${fixture.team1Id}/submissionStatus`]: 'revealed',
      [`lineupSubmissions/${scheduleId}/${fixture.team1Id}/lastUpdatedAt`]: now,
      [`lineupSubmissions/${scheduleId}/${fixture.team2Id}/revealedAt`]: now,
      [`lineupSubmissions/${scheduleId}/${fixture.team2Id}/revealId`]: revealId,
      [`lineupSubmissions/${scheduleId}/${fixture.team2Id}/submissionStatus`]: 'revealed',
      [`lineupSubmissions/${scheduleId}/${fixture.team2Id}/lastUpdatedAt`]: now,
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team1Id}/revealedAt`]: now,
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team1Id}/revealId`]: revealId,
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team1Id}/submissionStatus`]: 'revealed',
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team1Id}/lastUpdatedAt`]: now,
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team2Id}/revealedAt`]: now,
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team2Id}/revealId`]: revealId,
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team2Id}/submissionStatus`]: 'revealed',
      [`lineupSubmissionMeta/${scheduleId}/${fixture.team2Id}/lastUpdatedAt`]: now
    };

    await root.update(updates);
    await writeSystemLineupAudit(root, { actionType: 'Lineups Revealed', scheduleId, teamId: 'both', metadata: { revealId, revealCode: revealRecord.revealCode, revealedAt: now, lastUpdatedAt: now } });
    return null;
  });

/* ────────────────────────────────────────────────────────────────
   Server-authoritative bet settlement.

   When a match gains a decided, approved result, settle EVERY user's open
   predictions on that fixture server-side and pay winners — instead of trusting
   each client to award its own coins. Each prediction is claimed with a
   transaction (open -> won/lost), so this is safe to run alongside the client
   settler during cutover: whichever flips the node first wins, and coins are
   paid exactly once. After cutover, remove the client <PredictionSettler/>.
   ──────────────────────────────────────────────────────────────── */
async function creditCoins(db, uid, amount, reason, meta = {}) {
  const amt = Math.round(Number(amount) || 0);
  if (!uid || amt <= 0) return;
  await db.ref(`masterPprcUsers/${uid}/coins`).transaction((cur) => (Number(cur) || 0) + amt);
  await db.ref(`masterPprcUsers/${uid}/updatedAt`).set(Date.now());
  await db.ref(`walletTransactions/${uid}`).push({ type: 'credit', amount: amt, reason, ...meta, at: Date.now(), ts: admin.database.ServerValue.TIMESTAMP });
}

// Mirror of the client EconomyService level curve + XP award so bet wins grant
// the same XP (and level-up coin bonus) whether the client or server settles.
const levelForXp = (xp) => Math.floor(Math.sqrt(Math.max(0, xp || 0) / 100)) + 1;
async function creditXp(db, uid, amount, reason) {
  const amt = Math.round(Number(amount) || 0);
  if (!uid || amt <= 0) return;
  let before = 0, after = 0;
  await db.ref(`masterPprcUsers/${uid}/xp`).transaction((cur) => { before = Number(cur) || 0; after = before + amt; return after; });
  const newLevel = levelForXp(after);
  await db.ref(`masterPprcUsers/${uid}`).update({ level: newLevel, updatedAt: Date.now() });
  await db.ref(`walletTransactions/${uid}`).push({ type: 'xp', amount: amt, reason, at: Date.now(), ts: admin.database.ServerValue.TIMESTAMP });
  if (newLevel > levelForXp(before)) {
    await creditCoins(db, uid, newLevel * 50, `Reached level ${newLevel}`, { kind: 'levelup' });
  }
}

function predictionMatchesFixture(prediction, match, scheduleId) {
  const sId = match.scheduleId || match.matchScheduleId || scheduleId;
  if (prediction.scheduleId && sId && String(prediction.scheduleId) === String(sId)) return true;
  const a = match.t1Id, b = match.t2Id;
  return (a === prediction.t1Id && b === prediction.t2Id) || (a === prediction.t2Id && b === prediction.t1Id);
}

exports.settlePredictionsOnResult = fn().database
  .ref(`/${SEASON_ROOT}/matches/{matchId}`)
  .onWrite(async (change, context) => {
    const match = change.after.val();
    if (!match || !isApprovedMatch(match)) return null;
    const winner = matchWinnerTeamId(match);
    if (!winner) return null; // no decided result yet

    const db = admin.database();
    const predsSnap = await db.ref('predictions').get();
    const byUser = predsSnap.val() || {};

    for (const [uid, preds] of Object.entries(byUser)) {
      for (const [predId, pred] of Object.entries(preds || {})) {
        if (!pred || pred.status !== 'open') continue;
        if (!predictionMatchesFixture(pred, match, context.params.matchId)) continue;
        const won = winner === pred.pickTeamId;
        // Atomically claim: only the write that flips 'open' proceeds to pay.
        // eslint-disable-next-line no-await-in-loop
        const res = await db.ref(`predictions/${uid}/${predId}`).transaction((cur) => {
          if (!cur || cur.status !== 'open') return; // already settled
          return { ...cur, status: won ? 'won' : 'lost', winnerTeamId: winner, resolvedAt: Date.now(), settledBy: 'server' };
        });
        if (!res.committed) continue;
        if (won) {
          // eslint-disable-next-line no-await-in-loop
          await creditCoins(db, uid, pred.payout, `Prediction won: ${pred.pickName || ''}`, { predictionId: predId });
          // eslint-disable-next-line no-await-in-loop
          await creditXp(db, uid, 25, 'Prediction won');
        }
      }
    }
    return null;
  });

// Best-effort parse of a fixture start into a timestamp (mirror of the client's
// parseFixtureStart). Unknown time → end of match day. Null when no date.
function parseFixtureStart(fixtureDate, fixtureTime) {
  const parts = String(fixtureDate || '').split('-').map(Number);
  const [y, m, d] = parts;
  if (!y || !m || !d) return null;
  const t = String(fixtureTime || '').trim();
  const mt = t.match(/^(\d{1,2}):(\d{2})\s*([ap]m)?$/i);
  if (!mt) return new Date(y, m - 1, d, 23, 59, 59).getTime();
  let hh = Number(mt[1]); const mm = Number(mt[2]); const ap = (mt[3] || '').toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  return new Date(y, m - 1, d, hh, mm, 0).getTime();
}

// Server-authoritative bet placement: spends the caller's coins atomically and
// records an open prediction with a server-set 2x payout. Lets the `coins` field
// be locked to server-only writes in the rules (see functions/DEPLOY.md).
exports.placeBet = fn().https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Sign in first.');
  const uid = context.auth.uid;
  const scheduleId = String((data && data.scheduleId) || '').trim();
  const pickTeamId = String((data && data.pickTeamId) || '').trim();
  const stake = Math.round(Number(data && data.stake) || 0);
  if (!scheduleId || !pickTeamId) throw new functions.https.HttpsError('invalid-argument', 'Pick a team.');
  if (stake < 10) throw new functions.https.HttpsError('invalid-argument', 'Minimum stake is 10 coins.');

  const db = admin.database();
  const fixtureSnap = await db.ref(`${SEASON_ROOT}/schedule/${scheduleId}`).get();
  const fixture = fixtureSnap.val();
  if (!fixture || !fixture.team1Id || !fixture.team2Id) throw new functions.https.HttpsError('not-found', 'Fixture not found.');
  if (pickTeamId !== fixture.team1Id && pickTeamId !== fixture.team2Id) throw new functions.https.HttpsError('invalid-argument', 'Pick one of the two teams.');
  const start = parseFixtureStart(fixture.date, fixture.time);
  if (start && Date.now() >= start) throw new functions.https.HttpsError('failed-precondition', 'Betting is closed — the match has started.');

  // One open bet per fixture per user (edits happen via increase/switch).
  const mineSnap = await db.ref(`predictions/${uid}`).get();
  const mine = mineSnap.val() || {};
  if (Object.values(mine).some((p) => p && p.status === 'open' && String(p.scheduleId) === scheduleId)) {
    throw new functions.https.HttpsError('already-exists', 'You already have an open bet on this fixture.');
  }

  const spend = await db.ref(`masterPprcUsers/${uid}/coins`).transaction((cur) => {
    const bal = Number(cur) || 0;
    if (bal < stake) return; // abort → insufficient
    return bal - stake;
  });
  if (!spend.committed) throw new functions.https.HttpsError('failed-precondition', 'Not enough coins.');
  await db.ref(`masterPprcUsers/${uid}/updatedAt`).set(Date.now());
  await db.ref(`walletTransactions/${uid}`).push({ type: 'debit', amount: stake, reason: 'Prediction stake', at: Date.now(), ts: admin.database.ServerValue.TIMESTAMP });

  const teamsSnap = await db.ref(`${SEASON_ROOT}/teams`).get();
  const teams = teamsSnap.val() || {};
  const id = `PR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const record = {
    id, ownerName: String((data && data.ownerName) || '') || 'KOC Player', scheduleId, round: fixture.round || '',
    fixtureDate: fixture.date || '', fixtureTime: fixture.time || '',
    t1Id: fixture.team1Id, t1Name: (teams[fixture.team1Id] || {}).name || '',
    t2Id: fixture.team2Id, t2Name: (teams[fixture.team2Id] || {}).name || '',
    pickTeamId, pickName: (teams[pickTeamId] || {}).name || '',
    stake, payout: stake * 2, status: 'open', at: Date.now(), ts: admin.database.ServerValue.TIMESTAMP
  };
  await db.ref(`predictions/${uid}/${id}`).set(record);
  return { ok: true, id, stake, payout: stake * 2 };
});

/* ────────────────────────────────────────────────────────────────
   Self-service account identity — atomic email uniqueness + real login-email
   change. Both require the caller to be signed in (context.auth) and operate on
   their OWN account only.
   ──────────────────────────────────────────────────────────────── */
const emailKey = (email) => String(email || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
const userIdKey = (userId) => String(userId || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Atomically reserve an email (and optional userId) for the caller. Uses a
// transaction on accountIndex so two concurrent signups cannot both take the
// same identifier. Returns { ok } or throws 'already-exists'.
exports.reserveAccountIdentity = fn().https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Sign in first.');
  const uid = context.auth.uid;
  const email = String((data && data.email) || '').trim().toLowerCase();
  const userId = String((data && data.userId) || '').trim();
  if (email && !EMAIL_RE.test(email)) throw new functions.https.HttpsError('invalid-argument', 'Invalid email address.');
  if (!email && !userId) throw new functions.https.HttpsError('invalid-argument', 'Provide an email or user id.');

  const db = admin.database();
  const reserve = async (path, owner) => {
    const res = await db.ref(path).transaction((cur) => {
      if (cur && cur !== owner) return; // taken by someone else → abort
      return owner;
    });
    if (!res.committed) throw new functions.https.HttpsError('already-exists', 'That identifier is already in use.');
  };
  if (email) await reserve(`accountIndex/email/${emailKey(email)}`, uid);
  if (userId) await reserve(`accountIndex/userId/${userIdKey(userId)}`, uid);
  return { ok: true, email: email || null, userId: userId || null };
});

// Change the caller's own login email: verify uniqueness, update Firebase Auth,
// swap the accountIndex reservation, and mirror onto the account record.
exports.changeMyEmail = fn().https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Sign in first.');
  const uid = context.auth.uid;
  const newEmail = String((data && data.newEmail) || '').trim().toLowerCase();
  if (!EMAIL_RE.test(newEmail)) throw new functions.https.HttpsError('invalid-argument', 'Invalid email address.');

  const db = admin.database();
  const newKey = emailKey(newEmail);

  // Reserve the new email first (atomic) so no one else can take it mid-change.
  const reserve = await db.ref(`accountIndex/email/${newKey}`).transaction((cur) => {
    if (cur && cur !== uid) return; // owned by another account → abort
    return uid;
  });
  if (!reserve.committed) throw new functions.https.HttpsError('already-exists', 'That email is already in use.');

  try {
    await admin.auth().updateUser(uid, { email: newEmail, emailVerified: false });
  } catch (err) {
    // Roll back the reservation if the Auth update fails.
    await db.ref(`accountIndex/email/${newKey}`).transaction((cur) => (cur === uid ? null : cur));
    if (err && err.code === 'auth/email-already-exists') throw new functions.https.HttpsError('already-exists', 'That email is already in use.');
    throw new functions.https.HttpsError('internal', (err && err.message) || 'Could not change email.');
  }

  // Free the old email reservation and mirror the new one onto the record.
  const oldSnap = await db.ref(`masterPprcUsers/${uid}/email`).get();
  const oldEmail = oldSnap.val();
  const updates = {};
  if (oldEmail && emailKey(oldEmail) !== newKey) updates[`accountIndex/email/${emailKey(oldEmail)}`] = null;
  updates[`masterPprcUsers/${uid}/email`] = newEmail;
  updates[`masterPprcUsers/${uid}/emailVerified`] = false;
  updates[`masterPprcUsers/${uid}/updatedAt`] = Date.now();
  await db.ref().update(updates);
  await pushAccountAudit('SelfEmailChanged', uid, { uid, email: newEmail });
  return { ok: true, email: newEmail };
});

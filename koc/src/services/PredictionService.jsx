import { onValue, ref, runTransaction, serverTimestamp, update } from 'firebase/database';

import { db } from '../firebase';
import { awardCoins, awardXp, spendCoins } from './EconomyService';
import { lineWinnerSide } from '../utils/matchTeams';

const PREDICTIONS_PATH = 'predictions';

// Match winner (by decided lines) → returns the winning team id, or null if the
// match has no decided result yet.
export function matchWinnerTeamId(match) {
  if (!match) return null;
  let s1 = 0, s2 = 0;
  (match.lines || []).forEach((line) => {
    const w = lineWinnerSide(line, match);
    if (w === 1) s1 += 1; else if (w === 2) s2 += 1;
  });
  if (s1 === 0 && s2 === 0) return null;
  if (s1 === s2) return null;
  return s1 > s2 ? match.t1Id : match.t2Id;
}

// Best-effort parse of a fixture's start into a timestamp. Handles "7:00 PM",
// "19:00" and a bare date (locks at end of match day). Returns null if no date.
export function parseFixtureStart(fixtureDate, fixtureTime) {
  const [y, m, d] = String(fixtureDate || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const t = String(fixtureTime || '').trim();
  const match = t.match(/^(\d{1,2}):(\d{2})\s*([ap]m)?$/i);
  if (!match) return new Date(y, m - 1, d, 23, 59, 59).getTime(); // unknown time → end of match day
  let hh = Number(match[1]); const mm = Number(match[2]); const ap = (match[3] || '').toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  return new Date(y, m - 1, d, hh, mm, 0).getTime();
}

// Betting on a fixture is locked once its start time has passed. Free-form bets
// with no fixture date are never time-locked (they resolve on result only).
export function isBettingLocked(prediction, now = Date.now()) {
  const start = parseFixtureStart(prediction?.fixtureDate, prediction?.fixtureTime);
  return !!start && now >= start;
}

export function subscribePredictions(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${PREDICTIONS_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, p]) => ({ id, ...p })).sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}


// Flat list of every prediction from every user, for grouping by match on
// the public betting dashboard (subscribePredictionLeaderboard groups by
// user instead, for the coins-won leaderboard).
export function subscribeAllPredictions(callback) {
  return onValue(ref(db, PREDICTIONS_PATH), (snap) => {
    const root = snap.val() || {};
    const list = [];
    Object.entries(root).forEach(([uid, predictions]) => {
      Object.entries(predictions || {}).forEach(([id, p]) => {
        list.push({ uid, id, ...p });
      });
    });
    callback(list);
  });
}

export function subscribePredictionLeaderboard(callback) {
  return onValue(ref(db, PREDICTIONS_PATH), (snap) => {
    const root = snap.val() || {};
    const rows = Object.entries(root).map(([uid, predictions]) => {
      const list = Object.values(predictions || {});
      const won = list.filter(p => p.status === 'won').length;
      const lost = list.filter(p => p.status === 'lost').length;
      const open = list.filter(p => p.status === 'open').length;
      const staked = list.reduce((sum, p) => sum + (Number(p.stake) || 0), 0);
      const payout = list.filter(p => p.status === 'won').reduce((sum, p) => sum + (Number(p.payout) || 0), 0);
      const name = list.find(p => p.ownerName)?.ownerName || `Player ${uid.slice(0, 5)}`;
      return { uid, name, won, lost, open, staked, payout, total: list.length, score: won * 3 + open };
    }).filter(row => row.total > 0).sort((a, b) => b.score - a.score || b.payout - a.payout || b.staked - a.staked);
    callback(rows);
  });
}

/**
 * Stake coins on a head-to-head. Spends the stake atomically (throws
 * INSUFFICIENT), then records an open prediction with a 2× potential payout.
 */
export async function createPrediction(uid, { ownerName = '', scheduleId = '', round = '', fixtureDate = '', fixtureTime = '', t1Id, t1Name, t2Id, t2Name, pickTeamId, stake }) {
  const amt = Math.round(Number(stake) || 0);
  if (!uid || !pickTeamId || amt <= 0) throw new Error('Pick a team and a stake.');
  if (isBettingLocked({ fixtureDate, fixtureTime })) throw new Error('Betting is closed — the match has started.');
  await spendCoins(uid, amt, 'Prediction stake', { pickTeamId });
  const id = `PR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const record = {
    id, ownerName, scheduleId, round, fixtureDate, fixtureTime, t1Id, t1Name, t2Id, t2Name, pickTeamId,
    pickName: pickTeamId === t1Id ? t1Name : t2Name,
    stake: amt, payout: amt * 2, status: 'open',
    at: Date.now(), ts: serverTimestamp()
  };
  await update(ref(db, `${PREDICTIONS_PATH}/${uid}/${id}`), record);
  return record;
}

// Increase the stake on an OPEN bet before match time. Spends the extra coins and
// bumps the potential payout (2×). Throws if settled or past the lock.
export async function increasePrediction(uid, prediction, addStake) {
  const amt = Math.round(Number(addStake) || 0);
  if (!uid || !prediction?.id || amt <= 0) throw new Error('Enter coins to add.');
  if (prediction.status !== 'open') throw new Error('This bet is already settled.');
  if (isBettingLocked(prediction)) throw new Error('The match has started — bets are locked.');
  await spendCoins(uid, amt, 'Increase bet stake', { predictionId: prediction.id });
  const newStake = (Number(prediction.stake) || 0) + amt;
  await update(ref(db, `${PREDICTIONS_PATH}/${uid}/${prediction.id}`), { stake: newStake, payout: newStake * 2, updatedAt: Date.now() });
  return newStake;
}

// Change the picked team on an OPEN bet before match time (stake unchanged).
export async function changePredictionPick(uid, prediction, newPickTeamId) {
  if (!uid || !prediction?.id || !newPickTeamId) throw new Error('Pick a team.');
  if (prediction.status !== 'open') throw new Error('This bet is already settled.');
  if (isBettingLocked(prediction)) throw new Error('The match has started — bets are locked.');
  if (newPickTeamId !== prediction.t1Id && newPickTeamId !== prediction.t2Id) throw new Error('Pick one of the two teams.');
  const pickName = newPickTeamId === prediction.t1Id ? prediction.t1Name : prediction.t2Name;
  await update(ref(db, `${PREDICTIONS_PATH}/${uid}/${prediction.id}`), { pickTeamId: newPickTeamId, pickName, updatedAt: Date.now() });
  return pickName;
}

/**
 * Settle any open predictions whose fixture now has a decided result in `matches`.
 * Winners are paid 2× + XP; losers are marked lost. Returns the number settled.
 */
export async function settleOpenPredictions(uid, predictions, matches) {
  if (!uid) return 0;
  const open = (predictions || []).filter((p) => p.status === 'open');
  if (!open.length) return 0;

  let settled = 0;
  for (const p of open) {
    const match = (matches || []).find((m) => {
      const scheduleId = m.scheduleId || m.matchScheduleId;
      if (p.scheduleId && scheduleId && String(p.scheduleId) === String(scheduleId)) return true;
      const a = m.t1Id, b = m.t2Id;
      return (a === p.t1Id && b === p.t2Id) || (a === p.t2Id && b === p.t1Id);
    });
    if (!match) continue;
    const winner = matchWinnerTeamId(match);
    if (!winner) continue;
    const won = winner === p.pickTeamId;
    // Atomically claim this bet: only the pass that flips 'open' → settled
    // proceeds to award coins. This prevents a double payout when two passes
    // race (e.g. two open tabs, or a re-entrant settle), since spendCoins/
    // awardCoins are not part of the same transaction.
    // eslint-disable-next-line no-await-in-loop
    const res = await runTransaction(ref(db, `${PREDICTIONS_PATH}/${uid}/${p.id}`), (cur) => {
      if (!cur || cur.status !== 'open') return; // already settled → abort
      return { ...cur, status: won ? 'won' : 'lost', winnerTeamId: winner, resolvedAt: Date.now() };
    });
    if (!res.committed) continue; // another pass settled it first
    if (won) {
      // eslint-disable-next-line no-await-in-loop
      await awardCoins(uid, p.payout, `Prediction won: ${p.pickName}`, { predictionId: p.id });
      // eslint-disable-next-line no-await-in-loop
      await awardXp(uid, 25, 'Prediction won');
    }
    settled += 1;
  }
  return settled;
}

export { PREDICTIONS_PATH };

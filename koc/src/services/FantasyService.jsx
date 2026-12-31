import { onValue, ref, update } from 'firebase/database';

import { db } from '../firebase';
import { computeRecord } from './ClaimService';

const FANTASY_PATH = 'fantasyTeams';
export const MAX_PICKS = 5;

export function subscribeFantasyTeams(callback) {
  return onValue(ref(db, FANTASY_PATH), (snap) => {
    const val = snap.val() || {};
    callback(Object.values(val));
  });
}

export async function saveFantasyTeam(uid, master, name, picks) {
  if (!uid) throw new Error('Sign in to build a fantasy team.');
  const clean = (picks || []).slice(0, MAX_PICKS);
  if (!clean.length) throw new Error('Pick at least one player.');
  await update(ref(db, `${FANTASY_PATH}/${uid}`), {
    uid, owner: master?.fullName || 'Member', name: String(name || 'My Fantasy Team').trim(), picks: clean, updatedAt: Date.now()
  });
}

// Fantasy points = total real wins of the picked players.
export function scoreFantasyTeam(team, matches) {
  return (team.picks || []).reduce((sum, name) => sum + computeRecord(name, matches).wins, 0);
}

export function leaderboard(teams, matches) {
  return (teams || [])
    .map((t) => ({ ...t, points: scoreFantasyTeam(t, matches) }))
    .sort((a, b) => b.points - a.points);
}

export { FANTASY_PATH };

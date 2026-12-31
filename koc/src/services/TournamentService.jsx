import { onValue, ref, update } from 'firebase/database';

import { db } from '../firebase';
import { writeAuditLog } from './AuditService';

const TOURNAMENTS_PATH = 'tournaments';

export function subscribeTournaments(callback) {
  return onValue(ref(db, TOURNAMENTS_PATH), (snap) => {
    const val = snap.val() || {};
    const list = Object.values(val).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    callback(list);
  });
}

export async function createTournament(session, { name }) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Enter a tournament name.');
  const id = `T-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const record = { id, name: clean, format: 'single-elim', status: 'open', participants: {}, bracket: null, createdBy: session?.name || 'admin', createdAt: Date.now() };
  await update(ref(db, `${TOURNAMENTS_PATH}/${id}`), record);
  await writeAuditLog({ actionType: 'TournamentCreated', session, targetType: 'tournament', targetId: id, newValue: { name: clean } }).catch(() => {});
  return record;
}

export async function joinTournament(id, uid, master) {
  if (!id || !uid) return;
  await update(ref(db, `${TOURNAMENTS_PATH}/${id}/participants/${uid}`), {
    uid, name: master?.fullName || 'Member', playerId: master?.playerId || null,
    seedRating: Number(master?.seedRating) || 0, at: Date.now()
  });
}

export async function leaveTournament(id, uid) {
  if (!id || !uid) return;
  await update(ref(db), { [`${TOURNAMENTS_PATH}/${id}/participants/${uid}`]: null });
}

// Single-elimination bracket seeded by UTR (master seed rating), highest first.
export function buildBracket(participants) {
  const players = Object.values(participants || {}).sort((a, b) => (Number(b.seedRating) || 0) - (Number(a.seedRating) || 0));
  const rounds = [];
  let current = players.map((p) => ({ uid: p.uid, name: p.name, seedRating: p.seedRating || 0 }));
  while (current.length > 1) {
    const pairs = [];
    for (let i = 0; i < current.length; i += 2) {
      pairs.push({ a: current[i] || null, b: current[i + 1] || null });
    }
    rounds.push(pairs);
    current = pairs.map((pr) => pr.b ? { uid: '', name: 'TBD' } : pr.a); // byes advance
  }
  return rounds;
}

export async function generateBracket(id, participants, session) {
  const rounds = buildBracket(participants);
  await update(ref(db, `${TOURNAMENTS_PATH}/${id}`), { bracket: rounds, status: 'live' });
  await writeAuditLog({ actionType: 'TournamentBracketGenerated', session, targetType: 'tournament', targetId: id }).catch(() => {});
  return rounds;
}

export { TOURNAMENTS_PATH };

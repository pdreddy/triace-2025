import { get, orderByChild, query, ref, update, equalTo } from 'firebase/database';

import { db } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';
import { writeAuditLog } from './AuditService';
import { lineWinnerSide } from '../utils/matchTeams';

/* ────────────────────────────────────────────────────────────────
   Build claimable identities from the EXISTING league rosters.
   Players in this app are names inside team rosters, so the claim
   search runs live against loaded teams + matches (no migration).
   ──────────────────────────────────────────────────────────────── */

export function normalize(str) {
  return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function ratingOf(p) {
  const v = parseFloat(p?.actualUtr ?? p?.utr ?? p?.singlesUtr ?? '');
  return Number.isFinite(v) ? v : null;
}

// Win/loss record for a roster player, computed the same way as LeaguePlayers.
export function computeRecord(name, matches) {
  const nm = normalize(name);
  let wins = 0, losses = 0;
  (matches || []).forEach((m) => {
    (m.lines || []).forEach((line) => {
      const t1 = (line.players?.team1 || []).map((x) => normalize(x));
      const t2 = (line.players?.team2 || []).map((x) => normalize(x));
      const inT1 = t1.includes(nm);
      const inT2 = t2.includes(nm);
      if (!inT1 && !inT2) return;
      const winner = lineWinnerSide(line, m);
      if (!winner) return;
      if (winner === (inT1 ? 1 : 2)) wins += 1; else losses += 1;
    });
  });
  return { wins, losses, matches: wins + losses };
}

// Flatten every roster player into a claimable candidate.
export function buildRosterIndex(teams) {
  const out = [];
  Object.values(teams || {}).forEach((team) => {
    (team.players || []).forEach((p, idx) => {
      const name = typeof p === 'string' ? p : p?.name;
      if (!name) return;
      out.push({
        rosterKey: `${team.id}:${idx}`,
        name,
        normalized: normalize(name),
        teamId: team.id,
        teamName: team.name,
        teamAbbr: team.abbreviation,
        rating: ratingOf(p),
        isCaptain: idx === 0 || p?.isCaptain || false
      });
    });
  });
  return out;
}

// Names already claimed by an account (normalized) — so the search can show
// only the profiles still available to claim.
export async function getClaimedRosterNames() {
  try {
    const snap = await get(ref(db, ACCOUNT_PATHS.claimedRosters));
    return snap.exists() ? new Set(Object.keys(snap.val())) : new Set();
  } catch {
    return new Set();
  }
}

export async function getClaimedRosterForUid(uid) {
  if (!uid) return null;
  try {
    const snap = await get(ref(db, ACCOUNT_PATHS.claimedRosters));
    const rows = snap.exists() ? snap.val() : {};
    const found = Object.entries(rows || {}).find(([, row]) => row?.uid === uid);
    if (!found) return null;
    const [claimKey, row] = found;
    return { claimKey, ...(row || {}) };
  } catch {
    return null;
  }
}

// Search candidates by name / team / abbreviation. Requires 3+ characters.
export function searchRosterPlayers(teams, matches, rawQuery, limit = 12) {
  const q = normalize(rawQuery);
  if (!q || q.length < 3) return [];
  const index = buildRosterIndex(teams);
  const scored = [];
  index.forEach((cand) => {
    const hay = `${cand.normalized} ${normalize(cand.teamName)} ${normalize(cand.teamAbbr)}`;
    if (!hay.includes(q)) return;
    // Rank exact/prefix name matches first.
    let score = 0;
    if (cand.normalized === q) score = 3;
    else if (cand.normalized.startsWith(q)) score = 2;
    else if (cand.normalized.includes(q)) score = 1;
    scored.push({ ...cand, ...computeRecord(cand.name, matches), _score: score });
  });
  return scored.sort((a, b) => b._score - a._score || (b.rating || 0) - (a.rating || 0)).slice(0, limit);
}

/* ────────────────────────────────────────────────────────────────
   Claim requests (admin-approval path).

   OTP verification (phone via Firebase Phone Auth) is a documented Phase-2
   prerequisite; until it is enabled, every claim goes through admin approval,
   which is exactly the spec's fallback ("If verification fails → claimRequests,
   Admin approval required").
   ──────────────────────────────────────────────────────────────── */

export async function submitClaimRequest({ uid, master, target, note = '' }) {
  if (!uid) throw new Error('You must be signed in to claim a profile.');
  const requestId = `CR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const record = {
    requestId,
    uid,
    claimantName: master?.fullName || '',
    claimantEmail: master?.email || '',
    claimantPhone: master?.phone || '',
    target: {
      name: target.name,
      teamId: target.teamId || null,
      teamName: target.teamName || null,
      teamAbbr: target.teamAbbr || null,
      rating: target.rating ?? null
    },
    note,
    status: 'pending',
    assignedPlayerId: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  await update(ref(db), { [`${ACCOUNT_PATHS.claimRequests}/${requestId}`]: record });
  await writeAuditLog({
    actionType: 'ClaimRequested',
    session: { role: 'user', userId: uid, name: record.claimantName },
    targetType: 'claimRequest',
    targetId: requestId,
    newValue: { target: record.target }
  }).catch(() => {});
  return record;
}

// The most recent claim request for a user (drives the "pending" UX + finalize).
export async function getLatestClaimRequest(uid) {
  if (!uid) return null;
  try {
    const snap = await get(query(ref(db, ACCOUNT_PATHS.claimRequests), orderByChild('uid'), equalTo(uid)));
    if (!snap.exists()) return null;
    const rows = Object.values(snap.val());
    rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return rows[0] || null;
  } catch {
    return null;
  }
}

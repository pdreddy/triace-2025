import { get, ref, update } from 'firebase/database';

import { db } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';
import { writeAuditLog } from './AuditService';

/* ────────────────────────────────────────────────────────────────
   ID + text helpers
   ──────────────────────────────────────────────────────────────── */

// Human-ish, collision-resistant player id, e.g. PLYR-LQ8F3K-9A2.
export function generatePlayerId() {
  const rand = (n) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();
  return `PLYR-${Date.now().toString(36).toUpperCase().slice(-6)}-${rand(3)}`;
}

export function normalizeName(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// Tokens used to build the searchable index (prefix-friendly, deduped).
export function searchTokens(...parts) {
  const seen = new Set();
  parts
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .forEach((t) => seen.add(t));
  return Array.from(seen);
}

// Public id-based profile URLs were retired. Keep the helper for older call sites,
// but do not generate a misleading QR payload for new player records.
export function playerQrData(_playerId) {
  return '';
}

/* ────────────────────────────────────────────────────────────────
   Create player — atomic, future-ready record
   ──────────────────────────────────────────────────────────────── */

function buildPlayerRecord({ playerId, ownerUid, form, master, linkedRoster }) {
  const now = Date.now();
  const fullName = String(form.fullName || master?.fullName || '').trim();
  const singles = Number(form.singlesRating) || 0;
  const doubles = Number(form.doublesRating) || 0;
  const initialRating = Number(((singles + doubles) / (singles && doubles ? 2 : 1)).toFixed(2)) || singles || doubles || 0;

  return {
    playerId,
    ownerUid,
    uid: ownerUid,
    // Identity
    fullName,
    displayName: String(form.displayName || fullName.split(/\s+/)[0] || '').trim(),
    nickname: String(form.nickname || '').trim(),
    normalizedName: normalizeName(fullName),
    photoURL: form.photoURL || master?.photoURL || '',
    gender: form.gender || '',
    dob: form.dob || '',
    // Location
    city: String(form.city || '').trim(),
    state: String(form.state || '').trim(),
    country: String(form.country || '').trim(),
    // Play profile — Singles/Doubles UTR are the master seed rating
    dominantHand: form.dominantHand || '',
    playingStyle: form.playingStyle || '',
    singlesUtr: singles || null,
    doublesUtr: doubles || null,
    singlesRating: singles,
    doublesRating: doubles,
    initialRating,
    rating: initialRating,
    utr: singles || doubles || (form.utr ? Number(form.utr) : null),
    ntrp: form.ntrp ? Number(form.ntrp) : null,
    homeClub: String(form.homeClub || '').trim(),
    bio: String(form.bio || '').trim(),
    // System / future-ready modules (present but empty so later phases plug in
    // without a schema migration)
    qrData: playerQrData(playerId),
    joinDate: now,
    coins: 0,
    xp: 0,
    level: 1,
    status: 'active',
    verified: !!linkedRoster,
    claimStatus: linkedRoster ? 'claimed' : 'owned',
    linkedRoster: linkedRoster
      ? { name: linkedRoster.name, teamId: linkedRoster.teamId || null, teamName: linkedRoster.teamName || null, rosterKey: linkedRoster.rosterKey || null }
      : null,
    currentTeamId: linkedRoster?.teamId || null,
    stats: { singles: { wins: 0, losses: 0 }, doubles: { wins: 0, losses: 0 }, matches: 0 },
    matchHistory: {},
    teamHistory: {},
    achievements: {},
    badges: {},
    createdAt: now,
    updatedAt: now
  };
}

/**
 * Create a brand-new player and link it to the authenticated master user.
 * Everything is written in a single atomic multi-path update so the master
 * user, the player, the search index, and the alias all commit together.
 */
export async function createPlayer({ uid, master, form, linkedRoster = null }) {
  if (!uid) throw new Error('Missing user id.');

  // Self-service claim guard: a given league (roster) identity can only be
  // claimed once. Blocks a second person from claiming the same player.
  if (linkedRoster) {
    const key = normalizeName(linkedRoster.name);
    const claimedSnap = await get(ref(db, `${ACCOUNT_PATHS.claimedRosters}/${key}`));
    if (claimedSnap.exists() && claimedSnap.val()?.uid !== uid) {
      throw new Error('That player has already been claimed. If this is you, contact an admin.');
    }
  }

  const playerId = generatePlayerId();
  const player = buildPlayerRecord({ playerId, ownerUid: uid, form, master, linkedRoster });

  const updates = {};
  updates[`${ACCOUNT_PATHS.players}/${playerId}`] = player;
  updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/playerId`] = playerId;
  updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/profileCompleted`] = true;
  updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/seedRating`] = player.rating;
  updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/updatedAt`] = Date.now();

  // Ownership + reverse lookup
  updates[`${ACCOUNT_PATHS.playerClaims}/${playerId}`] = { playerId, uid, type: linkedRoster ? 'claimed' : 'created', at: Date.now() };
  updates[`${ACCOUNT_PATHS.playerAliases}/${uid}`] = playerId;
  if (linkedRoster) {
    updates[`${ACCOUNT_PATHS.claimedRosters}/${normalizeName(linkedRoster.name)}`] = { playerId, uid, name: linkedRoster.name, teamId: linkedRoster.teamId || null, at: Date.now() };
  }

  // Search index: token → playerId (fan-out for fast prefix search later)
  const tokens = searchTokens(player.fullName, player.displayName, player.nickname, player.city, player.homeClub);
  tokens.forEach((token) => {
    updates[`${ACCOUNT_PATHS.playerSearchIndex}/${token}/${playerId}`] = {
      playerId,
      name: player.fullName,
      city: player.city,
      rating: player.rating
    };
  });

  // Master ratings: canonical Singles/Doubles UTR, name-keyed, synced with the
  // player record. This is the seed rating future tournaments read.
  updates[`${ACCOUNT_PATHS.ratingsMaster}/${player.normalizedName}`] = {
    playerId, name: player.fullName,
    singlesUtr: player.singlesUtr, doublesUtr: player.doublesUtr,
    rating: player.rating, source: linkedRoster ? 'claim' : 'signup', updatedAt: Date.now()
  };

  await update(ref(db), updates);

  await writeAuditLog({
    actionType: 'PlayerCreated',
    session: { role: 'user', userId: uid, name: player.fullName },
    targetType: 'player',
    targetId: playerId,
    newValue: { playerId, fullName: player.fullName }
  }).catch(() => {});

  return player;
}

export async function getPlayer(playerId) {
  if (!playerId) return null;
  const snap = await get(ref(db, `${ACCOUNT_PATHS.players}/${playerId}`));
  return snap.exists() ? snap.val() : null;
}

/* ────────────────────────────────────────────────────────────────
   Lightweight duplicate detection used during Create Player
   ──────────────────────────────────────────────────────────────── */

// Returns up to `limit` existing players whose indexed tokens overlap the new
// player's name/city — surfaced as "possible existing players" before creating.
export async function findPossibleDuplicates({ fullName, city, homeClub }, limit = 5) {
  const tokens = searchTokens(fullName, city, homeClub);
  if (!tokens.length) return [];
  const found = new Map();
  await Promise.all(
    tokens.slice(0, 6).map(async (token) => {
      try {
        const snap = await get(ref(db, `${ACCOUNT_PATHS.playerSearchIndex}/${token}`));
        if (!snap.exists()) return;
        Object.values(snap.val() || {}).forEach((entry) => {
          if (entry?.playerId && !found.has(entry.playerId)) found.set(entry.playerId, entry);
        });
      } catch { /* ignore per-token failures */ }
    })
  );
  return Array.from(found.values()).slice(0, limit);
}

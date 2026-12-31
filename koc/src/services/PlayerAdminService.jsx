import { get, onValue, ref, update } from 'firebase/database';

import { auth, db } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';
import { isBootstrapSuperAdmin } from '../utils/roles';
import { writeAuditLog } from './AuditService';
import { generatePlayerId, normalizeName, playerQrData, searchTokens } from './PlayerService';

const PLAYER_ADMIN_PATH = 'playerAdmin';

/* ────────────────────────────────────────────────────────────────
   Claim review (admin). Approval creates the player record owned by the
   claimant; the claimant's own client finalizes the master-user link
   (owner-scoped write) via reconcileApprovedClaim in UserAccountContext.
   ──────────────────────────────────────────────────────────────── */

export function subscribeClaimRequests(callback) {
  const r = ref(db, ACCOUNT_PATHS.claimRequests);
  return onValue(r, (snap) => {
    const val = snap.val() || {};
    const list = Object.values(val).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    callback(list);
  });
}

function buildClaimedPlayer({ playerId, request }) {
  const now = Date.now();
  const target = request.target || {};
  const rating = Number(target.rating) || 0;
  return {
    playerId,
    ownerUid: request.uid,
    uid: request.uid,
    fullName: target.name || request.claimantName || '',
    displayName: (target.name || request.claimantName || '').split(/\s+/)[0] || '',
    nickname: '',
    normalizedName: normalizeName(target.name || request.claimantName || ''),
    photoURL: '',
    // Link back to the existing league identity so the profile can pull the
    // player's real match history / ratings by name + team.
    linkedRoster: { name: target.name || '', teamId: target.teamId || null, teamName: target.teamName || null },
    currentTeamId: target.teamId || null,
    city: '', state: '', country: '',
    dominantHand: '', playingStyle: '',
    singlesUtr: rating || null, doublesUtr: rating || null,
    singlesRating: rating, doublesRating: rating,
    initialRating: rating, rating,
    utr: rating || null, ntrp: null,
    homeClub: '', bio: '',
    qrData: playerQrData(playerId),
    joinDate: now,
    coins: 0, xp: 0, level: 1,
    status: 'active', verified: true, claimStatus: 'claimed',
    stats: { singles: { wins: 0, losses: 0 }, doubles: { wins: 0, losses: 0 }, matches: 0 },
    matchHistory: {}, teamHistory: {}, achievements: {}, badges: {},
    createdAt: now, updatedAt: now
  };
}

export async function approveClaim(request, adminSession) {
  if (!request?.requestId) throw new Error('Invalid claim request.');
  const playerId = request.assignedPlayerId || generatePlayerId();
  const player = buildClaimedPlayer({ playerId, request });

  const updates = {};
  updates[`${ACCOUNT_PATHS.players}/${playerId}`] = player;
  updates[`${ACCOUNT_PATHS.playerClaims}/${playerId}`] = { playerId, uid: request.uid, type: 'claimed', requestId: request.requestId, at: Date.now() };
  // Search index so the claimed player is discoverable.
  searchTokens(player.fullName, player.linkedRoster?.teamName).forEach((token) => {
    updates[`${ACCOUNT_PATHS.playerSearchIndex}/${token}/${playerId}`] = { playerId, name: player.fullName, city: '', rating: player.rating };
  });
  // Sync the claimed player's roster UTR into master ratings.
  updates[`${ACCOUNT_PATHS.ratingsMaster}/${player.normalizedName}`] = {
    playerId, name: player.fullName,
    singlesUtr: player.singlesUtr, doublesUtr: player.doublesUtr,
    rating: player.rating, source: 'claim', updatedAt: Date.now()
  };
  // Mark the request approved + carry the assigned id so the claimant finalizes.
  updates[`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/status`] = 'approved';
  updates[`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/assignedPlayerId`] = playerId;
  updates[`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/reviewedBy`] = adminSession?.name || adminSession?.userId || 'admin';
  updates[`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/reviewedAt`] = Date.now();
  updates[`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/updatedAt`] = Date.now();

  await update(ref(db), updates);
  await writeAuditLog({
    actionType: 'ClaimApproved',
    session: adminSession,
    targetType: 'claimRequest',
    targetId: request.requestId,
    newValue: { playerId, uid: request.uid, name: player.fullName }
  }).catch(() => {});
  return { playerId, player };
}

export async function rejectClaim(request, reason, adminSession) {
  if (!request?.requestId) throw new Error('Invalid claim request.');
  await update(ref(db), {
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/status`]: 'rejected',
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/rejectReason`]: reason || '',
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/reviewedBy`]: adminSession?.name || adminSession?.userId || 'admin',
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/reviewedAt`]: Date.now(),
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/updatedAt`]: Date.now()
  });
  await writeAuditLog({
    actionType: 'ClaimRejected',
    session: adminSession,
    targetType: 'claimRequest',
    targetId: request.requestId,
    newValue: { reason: reason || '' }
  }).catch(() => {});
}

// Delete a claim request outright. Removes it from claimRequests, which the
// live subscription then reflects everywhere (admin list + the claimant's own
// "latest request" lookup), freeing them to submit a fresh claim.
export async function deleteClaimRequest(request, adminSession) {
  if (!request?.requestId) throw new Error('Invalid claim request.');
  await update(ref(db), { [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}`]: null });
  await writeAuditLog({
    actionType: 'ClaimDeleted',
    session: adminSession,
    targetType: 'claimRequest',
    targetId: request.requestId,
    oldValue: { status: request.status, uid: request.uid, name: request.target?.name || '', assignedPlayerId: request.assignedPlayerId || null }
  }).catch(() => {});
}

// Reset a reviewed (approved/rejected) claim back to pending for re-review,
// clearing the review metadata. NOTE: this does not remove a player record that
// a prior approval may have created — owner/server-admin scoped data can only be
// unwound in the server-verified admin pass; the caller warns about this.
export async function resetClaimRequest(request, adminSession) {
  if (!request?.requestId) throw new Error('Invalid claim request.');
  await update(ref(db), {
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/status`]: 'pending',
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/rejectReason`]: null,
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/assignedPlayerId`]: null,
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/reviewedBy`]: null,
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/reviewedAt`]: null,
    [`${ACCOUNT_PATHS.claimRequests}/${request.requestId}/updatedAt`]: Date.now()
  });
  await writeAuditLog({
    actionType: 'ClaimReset',
    session: adminSession,
    targetType: 'claimRequest',
    targetId: request.requestId,
    newValue: { status: 'pending' }
  }).catch(() => {});
}

/* ────────────────────────────────────────────────────────────────
   Admin player controls — lock / merge / transfer.
   Stored under an admin-managed node (auth != null) so they follow the same
   trust model as the rest of the app and never require owner credentials.
   The public profile overlays this metadata on top of players/{id}.
   ──────────────────────────────────────────────────────────────── */

export async function setPlayerLock(playerId, locked, adminSession) {
  await update(ref(db), {
    [`${PLAYER_ADMIN_PATH}/${playerId}/locked`]: !!locked,
    [`${PLAYER_ADMIN_PATH}/${playerId}/updatedAt`]: Date.now()
  });
  await writeAuditLog({
    actionType: locked ? 'PlayerLocked' : 'PlayerUnlocked',
    session: adminSession,
    targetType: 'player',
    targetId: playerId
  }).catch(() => {});
}

export async function mergePlayers(sourceId, targetId, adminSession) {
  if (!sourceId || !targetId || sourceId === targetId) throw new Error('Pick two different players to merge.');
  await update(ref(db), {
    [`${PLAYER_ADMIN_PATH}/${sourceId}/mergedInto`]: targetId,
    [`${PLAYER_ADMIN_PATH}/${sourceId}/updatedAt`]: Date.now()
  });
  await writeAuditLog({
    actionType: 'PlayersMerged',
    session: adminSession,
    targetType: 'player',
    targetId: sourceId,
    newValue: { mergedInto: targetId }
  }).catch(() => {});
}

export async function getPlayerAdmin(playerId) {
  if (!playerId) return null;
  const snap = await get(ref(db, `${PLAYER_ADMIN_PATH}/${playerId}`));
  return snap.exists() ? snap.val() : null;
}

// Live list of every player profile (self-claimed via onboarding OR admin-approved).
// This is the set the claims screen was missing — most players are created by the
// self-service claim flow and never appear as a claimRequest.
export function subscribeAllPlayers(callback) {
  const r = ref(db, ACCOUNT_PATHS.players);
  return onValue(r, (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, p]) => ({ ...(p || {}), playerId: p?.playerId || id }));
    list.sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')));
    callback(list);
  });
}

// Live admin-overlay metadata (lock / merge flags) keyed by playerId.
export function subscribePlayerAdmin(callback) {
  return onValue(ref(db, PLAYER_ADMIN_PATH), (snap) => callback(snap.val() || {}));
}

/* ────────────────────────────────────────────────────────────────
   Privileged admin actions — client-side direct writes. These succeed only when
   the operator is signed in with a Firebase account whose masterPprcUsers role is
   'admin'/'super_admin' (the security rules enforce it). No Cloud Functions
   required; deploy the updated database rules: firebase deploy --only database.
   ──────────────────────────────────────────────────────────────── */

function friendlyAdminError(e) {
  const code = e?.code || '';
  const msg = e?.message || 'Action failed.';
  if (code === 'PERMISSION_DENIED' || /permission_denied|permission denied/i.test(msg)) {
    return 'Not permitted — sign in with your super-admin account, and make sure the updated database rules are deployed.';
  }
  return msg;
}

const norm = (s) => String(s || '').toLowerCase().trim().replace(/\s+/g, ' ');

// Pre-flight: these actions run as the signed-in Firebase user, so the operator
// must be a real account flagged admin/super_admin — not the guest session the
// admin-username login uses. Gives a precise reason instead of a generic denial.
async function assertSuperAdminSession() {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    throw new Error('You are signed in with the admin-username login, which uses a guest session. Sign out and sign in with your super-admin email/password account to manage profiles.');
  }
  if (isBootstrapSuperAdmin(user.uid)) return user; // bootstrap super-admin (no role write needed)
  let role = null;
  try { role = (await get(ref(db, `${ACCOUNT_PATHS.masterUsers}/${user.uid}/role`))).val(); } catch { /* read blocked → treat as not-admin below */ }
  if (role !== 'admin' && role !== 'super_admin') {
    throw new Error(`This account isn't flagged as super-admin yet. In the Firebase console set masterPprcUsers/${user.uid}/role to "super_admin", then sign in again.`);
  }
  return user;
}

// Fully unclaim a player so the roster identity can be claimed again: removes the
// player record, frees the roster-name lock, unlinks the owning account, and
// clears derived indexes. Runs as the signed-in super-admin.
export async function adminUnclaimPlayer(playerId, adminSession) {
  try {
    await assertSuperAdminSession();
    const id = String(playerId || '').trim();
    if (!id) throw new Error('playerId is required.');
    const player = (await get(ref(db, `${ACCOUNT_PATHS.players}/${id}`))).val();
    if (!player) throw new Error('Player not found.');
    const uid = player.ownerUid || player.uid || null;
    const rosterName = player.linkedRoster?.name || player.fullName || '';

    const updates = {};
    updates[`${ACCOUNT_PATHS.players}/${id}`] = null;
    updates[`${ACCOUNT_PATHS.playerClaims}/${id}`] = null;
    updates[`${PLAYER_ADMIN_PATH}/${id}`] = null;
    if (uid) {
      updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/playerId`] = null;
      updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/profileCompleted`] = false;
      updates[`${ACCOUNT_PATHS.masterUsers}/${uid}/updatedAt`] = Date.now();
    }

    // Free the roster lock by finding the entry that points at THIS player.
    const claimed = (await get(ref(db, ACCOUNT_PATHS.claimedRosters))).val() || {};
    Object.entries(claimed).forEach(([key, entry]) => {
      if (entry && (entry.playerId === id || (uid && entry.uid === uid) || norm(entry.name) === norm(rosterName))) {
        updates[`${ACCOUNT_PATHS.claimedRosters}/${key}`] = null;
      }
    });

    // Remove the player from any search-index tokens.
    const idx = (await get(ref(db, ACCOUNT_PATHS.playerSearchIndex))).val() || {};
    Object.entries(idx).forEach(([token, entries]) => {
      if (entries && Object.prototype.hasOwnProperty.call(entries, id)) {
        updates[`${ACCOUNT_PATHS.playerSearchIndex}/${token}/${id}`] = null;
      }
    });

    await update(ref(db), updates);
    await writeAuditLog({ actionType: 'AdminPlayerUnclaimed', session: adminSession, targetType: 'player', targetId: id, oldValue: { uid, name: rosterName } }).catch(() => {});
    return { ok: true, playerId: id, uid, freedName: rosterName };
  } catch (e) { throw new Error(friendlyAdminError(e)); }
}

// Update an account's contact email and/or phone in the master record. NOTE: this
// updates the stored contact email, NOT the Firebase Auth login email (that needs
// the Admin SDK / a Cloud Function). Runs as the signed-in super-admin.
export async function adminUpdateContact(uid, { email, phone } = {}, adminSession) {
  try {
    await assertSuperAdminSession();
    const id = String(uid || '').trim();
    if (!id) throw new Error('uid is required.');
    const updates = { [`${ACCOUNT_PATHS.masterUsers}/${id}/updatedAt`]: Date.now() };
    if (email && email.trim()) updates[`${ACCOUNT_PATHS.masterUsers}/${id}/email`] = email.trim().toLowerCase();
    if (phone && phone.trim()) {
      updates[`${ACCOUNT_PATHS.masterUsers}/${id}/phone`] = phone.trim();
      const pk = phone.trim().replace(/^\+/, '').replace(/[^\d]/g, '');
      if (pk) updates[`${ACCOUNT_PATHS.phoneIndex}/${pk}`] = id;
    }
    await update(ref(db), updates);
    await writeAuditLog({ actionType: 'AdminContactUpdated', session: adminSession, targetType: 'user', targetId: id, newValue: { email: email || null, phone: phone || null } }).catch(() => {});
    return { ok: true, uid: id };
  } catch (e) { throw new Error(friendlyAdminError(e)); }
}

// Set an account's role (user / captain / admin / super_admin). Runs as the
// signed-in super-admin; the rules only permit an admin/super_admin to change a
// role, so this replaces the console for future promotions.
const ALLOWED_ROLES = ['user', 'captain', 'admin', 'super_admin'];
export async function setAccountRole(uid, role, adminSession) {
  try {
    await assertSuperAdminSession();
    const id = String(uid || '').trim();
    const next = String(role || '').trim().toLowerCase();
    if (!id) throw new Error('Account UID is required.');
    if (!ALLOWED_ROLES.includes(next)) throw new Error('Pick a valid role.');
    await update(ref(db), {
      [`${ACCOUNT_PATHS.masterUsers}/${id}/role`]: next,
      [`${ACCOUNT_PATHS.masterUsers}/${id}/updatedAt`]: Date.now()
    });
    await writeAuditLog({ actionType: 'AdminRoleSet', session: adminSession, targetType: 'user', targetId: id, newValue: { role: next } }).catch(() => {});
    return { ok: true, uid: id, role: next };
  } catch (e) { throw new Error(friendlyAdminError(e)); }
}

export { PLAYER_ADMIN_PATH };

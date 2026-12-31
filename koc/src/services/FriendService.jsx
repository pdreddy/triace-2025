import { get, onValue, ref, update } from 'firebase/database';

import { db } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';
import { searchTokens } from './PlayerService';
import { sendNotification } from './NotificationService';

const FRIENDS_PATH = 'friends';
const FRIEND_REQUESTS_PATH = 'friendRequests';

/* ── Member search (over public players, which carry ownerUid) ─────────── */
export async function searchMembers(query, excludeUid, limit = 10) {
  const tokens = searchTokens(query);
  if (!tokens.length) return [];
  const ids = new Set();
  await Promise.all(tokens.slice(0, 4).map(async (token) => {
    try {
      const snap = await get(ref(db, `${ACCOUNT_PATHS.playerSearchIndex}/${token}`));
      if (snap.exists()) Object.values(snap.val()).forEach((e) => e?.playerId && ids.add(e.playerId));
    } catch { /* ignore */ }
  }));
  const members = [];
  await Promise.all(Array.from(ids).slice(0, limit * 2).map(async (playerId) => {
    try {
      const snap = await get(ref(db, `${ACCOUNT_PATHS.players}/${playerId}`));
      if (!snap.exists()) return;
      const p = snap.val();
      if (!p.ownerUid || p.ownerUid === excludeUid) return;
      members.push({ ownerUid: p.ownerUid, playerId, name: p.fullName, photoURL: p.photoURL || '' });
    } catch { /* ignore */ }
  }));
  return members.slice(0, limit);
}

/* ── Subscriptions ────────────────────────────────────────────────────── */
export function subscribeFriends(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${FRIENDS_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    callback(Object.values(val).sort((a, b) => (b.since || 0) - (a.since || 0)));
  });
}
export function subscribeFriendRequests(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${FRIEND_REQUESTS_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([fromUid, r]) => ({ fromUid, ...r })).sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}

/* ── Mutations ────────────────────────────────────────────────────────── */
export async function sendFriendRequest(fromUid, fromMaster, target) {
  if (!fromUid || !target?.ownerUid || fromUid === target.ownerUid) return;
  await update(ref(db, `${FRIEND_REQUESTS_PATH}/${target.ownerUid}/${fromUid}`), {
    fromUid, fromName: fromMaster?.fullName || 'A KOC member', at: Date.now(), status: 'pending'
  });
  await sendNotification(target.ownerUid, {
    type: 'friend_request',
    title: `${fromMaster?.fullName || 'Someone'} sent you a friend request`,
    meta: { fromUid }
  }).catch(() => {});
}

export async function acceptFriendRequest(uid, master, req) {
  if (!uid || !req?.fromUid) return;
  const now = Date.now();
  await update(ref(db), {
    [`${FRIENDS_PATH}/${uid}/${req.fromUid}`]: { uid: req.fromUid, name: req.fromName || 'Member', since: now },
    [`${FRIENDS_PATH}/${req.fromUid}/${uid}`]: { uid, name: master?.fullName || 'Member', since: now },
    [`${FRIEND_REQUESTS_PATH}/${uid}/${req.fromUid}`]: null
  });
  await sendNotification(req.fromUid, {
    type: 'friend_accept',
    title: `${master?.fullName || 'Your request'} accepted your friend request`,
    meta: { uid }
  }).catch(() => {});
}

export async function declineFriendRequest(uid, req) {
  if (!uid || !req?.fromUid) return;
  await update(ref(db), { [`${FRIEND_REQUESTS_PATH}/${uid}/${req.fromUid}`]: null });
}

export async function removeFriend(uid, friendUid) {
  if (!uid || !friendUid) return;
  await update(ref(db), {
    [`${FRIENDS_PATH}/${uid}/${friendUid}`]: null,
    [`${FRIENDS_PATH}/${friendUid}/${uid}`]: null
  });
}

export { FRIENDS_PATH, FRIEND_REQUESTS_PATH };

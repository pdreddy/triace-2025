import { onValue, push, ref, serverTimestamp, update } from 'firebase/database';

import { db } from '../firebase';

const NOTIFICATIONS_PATH = 'notifications';

/**
 * Lightweight in-app notifications. Writable by any authed user (so friend
 * requests, prediction results, etc. can notify a target uid), readable by the
 * owner. A push/email transport can layer on top later without schema changes.
 */
export async function sendNotification(toUid, { type = 'info', title, body = '', meta = {} }) {
  if (!toUid || !title) return;
  await push(ref(db, `${NOTIFICATIONS_PATH}/${toUid}`), {
    type, title, body, meta, read: false, at: Date.now(), ts: serverTimestamp()
  });
}

export function subscribeNotifications(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${NOTIFICATIONS_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, n]) => ({ id, ...n })).sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}

export function unreadCount(list) {
  return (list || []).filter((n) => !n.read).length;
}

export async function markRead(uid, id) {
  if (!uid || !id) return;
  await update(ref(db, `${NOTIFICATIONS_PATH}/${uid}/${id}`), { read: true });
}

export async function markAllRead(uid, list) {
  if (!uid) return;
  const updates = {};
  (list || []).filter((n) => !n.read).forEach((n) => { updates[`${NOTIFICATIONS_PATH}/${uid}/${n.id}/read`] = true; });
  if (Object.keys(updates).length) await update(ref(db), updates);
}

export { NOTIFICATIONS_PATH };

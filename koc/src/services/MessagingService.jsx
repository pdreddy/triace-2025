import { onValue, push, ref, serverTimestamp, update } from 'firebase/database';

import { db } from '../firebase';
import { sendNotification } from './NotificationService';

const MESSAGES_PATH = 'messages';
const THREADS_PATH = 'messageThreads';

// Deterministic thread id for a pair of users.
export function threadIdFor(a, b) {
  return [a, b].sort().join('__');
}

export function subscribeThreads(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${THREADS_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([threadId, t]) => ({ threadId, ...t })).sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}

export function subscribeMessages(threadId, callback) {
  if (!threadId) return () => {};
  return onValue(ref(db, `${MESSAGES_PATH}/${threadId}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, m]) => ({ id, ...m })).sort((a, b) => (a.at || 0) - (b.at || 0));
    callback(list);
  });
}

export async function sendMessage({ fromUid, fromName, toUid, toName, text }) {
  const body = String(text || '').trim();
  if (!fromUid || !toUid || !body) return;
  const threadId = threadIdFor(fromUid, toUid);
  const now = Date.now();
  await push(ref(db, `${MESSAGES_PATH}/${threadId}`), { from: fromUid, text: body, at: now, ts: serverTimestamp() });
  await update(ref(db), {
    [`${THREADS_PATH}/${fromUid}/${threadId}`]: { threadId, withUid: toUid, withName: toName || 'Member', last: body, at: now, unread: false },
    [`${THREADS_PATH}/${toUid}/${threadId}`]: { threadId, withUid: fromUid, withName: fromName || 'Member', last: body, at: now, unread: true }
  });
  await sendNotification(toUid, { type: 'message', title: `New message from ${fromName || 'a member'}`, body, meta: { threadId, fromUid } }).catch(() => {});
}

export async function markThreadRead(uid, threadId) {
  if (!uid || !threadId) return;
  await update(ref(db, `${THREADS_PATH}/${uid}/${threadId}`), { unread: false }).catch(() => {});
}

export { MESSAGES_PATH, THREADS_PATH };

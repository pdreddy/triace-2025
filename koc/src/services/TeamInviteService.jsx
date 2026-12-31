import { onValue, push, ref, update } from 'firebase/database';

import { db } from '../firebase';
import { sendNotification } from './NotificationService';
import { writeAuditLog } from './AuditService';

const INVITES_PATH = 'teamInvitations';
const MEMBERSHIPS_PATH = 'teamMemberships';

export function subscribeTeamInvites(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${INVITES_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, i]) => ({ id, ...i })).filter((i) => i.status === 'pending').sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}

export async function sendTeamInvite(session, toUid, { teamId, teamName }) {
  if (!toUid || !teamName) throw new Error('Enter a member and a team.');
  await push(ref(db, `${INVITES_PATH}/${toUid}`), {
    teamId: teamId || null, teamName, fromName: session?.name || session?.teamName || 'Captain', at: Date.now(), status: 'pending'
  });
  await sendNotification(toUid, { type: 'system', title: `You're invited to join ${teamName}`, meta: { teamId } }).catch(() => {});
  await writeAuditLog({ actionType: 'TeamInviteSent', session, targetType: 'user', targetId: toUid, newValue: { teamName } }).catch(() => {});
}

export async function acceptTeamInvite(uid, master, invite) {
  if (!uid || !invite?.id) return;
  await update(ref(db), {
    [`${INVITES_PATH}/${uid}/${invite.id}/status`]: 'accepted',
    [`${MEMBERSHIPS_PATH}/${invite.teamId || invite.teamName}/${uid}`]: { uid, name: master?.fullName || 'Member', since: Date.now() }
  });
}

export async function declineTeamInvite(uid, invite) {
  if (!uid || !invite?.id) return;
  await update(ref(db), { [`${INVITES_PATH}/${uid}/${invite.id}/status`]: 'declined' });
}

export { INVITES_PATH, MEMBERSHIPS_PATH };

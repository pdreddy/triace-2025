import { onValue, ref, update } from 'firebase/database';

import { db } from '../firebase';
import { writeAuditLog } from './AuditService';

const SPONSORS_PATH = 'sponsors';
export const TIERS = ['Platinum', 'Gold', 'Silver', 'Community'];
const TIER_ORDER = { Platinum: 0, Gold: 1, Silver: 2, Community: 3 };

export function subscribeSponsors(callback) {
  return onValue(ref(db, SPONSORS_PATH), (snap) => {
    const val = snap.val() || {};
    const list = Object.values(val).sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9) || (b.createdAt || 0) - (a.createdAt || 0));
    callback(list);
  });
}

export async function addSponsor(session, { name, tier, url, blurb }) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Enter a sponsor name.');
  const id = `SP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  await update(ref(db, `${SPONSORS_PATH}/${id}`), {
    id, name: clean, tier: tier || 'Community', url: String(url || '').trim(), blurb: String(blurb || '').trim(), createdAt: Date.now()
  });
  await writeAuditLog({ actionType: 'SponsorAdded', session, targetType: 'sponsor', targetId: id, newValue: { name: clean, tier } }).catch(() => {});
}

export async function removeSponsor(id, session) {
  if (!id) return;
  await update(ref(db), { [`${SPONSORS_PATH}/${id}`]: null });
  await writeAuditLog({ actionType: 'SponsorRemoved', session, targetType: 'sponsor', targetId: id }).catch(() => {});
}

export { SPONSORS_PATH };

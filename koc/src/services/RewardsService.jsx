import { onValue, push, ref, serverTimestamp } from 'firebase/database';

import { db } from '../firebase';
import { awardBadge, awardXp, spendCoins } from './EconomyService';

const REDEMPTIONS_PATH = 'rewardRedemptions';

// Static catalog — cosmetic/functional perks bought with virtual coins. A later
// phase can move this to `rewardsCatalog` in RTDB for admin-managed rewards.
export const REWARDS_CATALOG = [
  { id: 'xp-boost', icon: '⚡', name: 'XP Boost', desc: '+150 XP added to your profile instantly', cost: 200, kind: 'xp', xp: 150 },
  { id: 'profile-frame-gold', icon: '🖼️', name: 'Gold Profile Frame', desc: 'A gold frame around your player avatar', cost: 500, kind: 'cosmetic' },
  { id: 'name-highlight', icon: '✨', name: 'Name Highlight', desc: 'Your name glows on leaderboards', cost: 400, kind: 'cosmetic' },
  { id: 'badge-supporter', icon: '💎', name: 'Supporter Badge', desc: 'Show your support with a permanent badge', cost: 300, kind: 'badge', badgeId: 'supporter' },
  { id: 'mystery-box', icon: '🎁', name: 'Mystery Box', desc: 'Random 50–300 coins back — feeling lucky?', cost: 250, kind: 'mystery' }
];

export function subscribeRedemptions(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${REDEMPTIONS_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, r]) => ({ id, ...r })).sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}

/**
 * Redeem a reward: atomically spends coins first (throws INSUFFICIENT), then
 * applies the reward effect and records the redemption.
 */
export async function redeemReward(uid, reward) {
  if (!uid || !reward) throw new Error('Invalid reward.');
  await spendCoins(uid, reward.cost, `Redeemed: ${reward.name}`, { rewardId: reward.id });

  let outcome = { effect: reward.kind };
  if (reward.kind === 'xp') {
    await awardXp(uid, reward.xp || 0, `Reward: ${reward.name}`);
    outcome.xp = reward.xp;
  } else if (reward.kind === 'badge') {
    await awardBadge(uid, reward.badgeId, reward.name);
    outcome.badge = reward.badgeId;
  } else if (reward.kind === 'mystery') {
    const payout = 50 + Math.floor(Math.random() * 251); // 50–300
    const { awardCoins } = await import('./EconomyService');
    await awardCoins(uid, payout, 'Mystery box payout', { rewardId: reward.id });
    outcome.payout = payout;
  }

  await push(ref(db, `${REDEMPTIONS_PATH}/${uid}`), {
    rewardId: reward.id, name: reward.name, cost: reward.cost, outcome, at: Date.now(), ts: serverTimestamp()
  });
  return outcome;
}

export { REDEMPTIONS_PATH };

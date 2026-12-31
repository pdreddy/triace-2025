// The wallet, bets and rewards for the Supabase build of KOC: the same exports as services/EconomyService, PredictionService and RewardsService,
// but every change is a server call (the server owns coins, XP and prices). Values refresh every 15 s and right after your own actions.
import { call } from './client.js';
import { levelForXp, parseFixtureStart, matchWinnerTeamId } from '@pprc/core/kocEconomy.js';

const refreshers = new Set();
const act = async (name, data) => { try { return await call(name, data); } finally { refreshers.forEach(run => run()); } };
function subscribe(load, callback, intervalMs = 15000) {
  let stopped = false;
  const run = () => load().then(value => { if (!stopped) callback(value); }, () => {});
  refreshers.add(run); run(); const timer = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState === 'visible') run(); }, intervalMs);
  return () => { stopped = true; refreshers.delete(run); clearInterval(timer); };
}
const newest = list => list.sort((a, b) => (b.at || 0) - (a.at || 0));
const serverOnly = what => () => { throw new Error(`${what} is done by the server now.`); };

/* ── EconomyService ───────────────────────────────────────────────────── */
export const WALLET_TX_PATH = 'walletTransactions';
export const REDEMPTIONS_PATH = 'rewardRedemptions';
export const PREDICTIONS_PATH = 'predictions';
export { levelForXp, parseFixtureStart, matchWinnerTeamId };
export const xpForLevel = level => Math.pow(Math.max(1, level) - 1, 2) * 100;
export function levelProgress(xp) {
  const level = levelForXp(xp), base = xpForLevel(level), next = xpForLevel(level + 1);
  return { level, base, next, pct: next > base ? Math.min(100, Math.round(((xp - base) / (next - base)) * 100)) : 100, toNext: Math.max(0, next - (xp || 0)) };
}
export const subscribeWallet = (uid, callback) => (uid ? subscribe(() => call('kocWallet'), w => callback(newest(w.transactions.map((t, i) => ({ id: `${t.at}-${i}`, ...t })))) ) : () => {});
export const awardCoins = serverOnly('Awarding coins');
export const spendCoins = serverOnly('Spending coins');
export const awardXp = serverOnly('Awarding XP');
export const awardBadge = serverOnly('Awarding badges');
export const canClaimDaily = master => !master?.lastBonusAt || (Date.now() - master.lastBonusAt) >= 86_400_000;
export const claimDailyBonus = async (uid, master) => (!uid || !canClaimDaily(master) ? { claimed: false } : act('kocDailyBonus'));

/* ── PredictionService ────────────────────────────────────────────────── */
export const isBettingLocked = (prediction, now = Date.now()) => { const start = parseFixtureStart(prediction?.fixtureDate, prediction?.fixtureTime); return !!start && now >= start; };
export const subscribePredictions = (uid, callback) => (uid ? subscribe(() => call('kocWallet'), w => callback(newest(Object.entries(w.predictions).map(([id, p]) => ({ id, ...p }))))) : () => {});
const allPredictions = () => call('kocAllPredictions').then(r => r.predictions);
export const subscribeAllPredictions = callback => subscribe(allPredictions, root => callback(Object.entries(root).flatMap(([uid, list]) => Object.entries(list || {}).map(([id, p]) => ({ uid, id, ...p })))));
export const subscribePredictionLeaderboard = callback => subscribe(allPredictions, root => callback(Object.entries(root).map(([uid, predictions]) => {
  const list = Object.values(predictions || {}), count = status => list.filter(p => p.status === status).length, won = count('won'), open = count('open');
  const payout = list.filter(p => p.status === 'won').reduce((sum, p) => sum + (Number(p.payout) || 0), 0), staked = list.reduce((sum, p) => sum + (Number(p.stake) || 0), 0);
  return { uid, name: list.find(p => p.ownerName)?.ownerName || `Player ${uid.slice(0, 5)}`, won, lost: count('lost'), open, staked, payout, total: list.length, score: won * 3 + open };
}).filter(row => row.total > 0).sort((a, b) => b.score - a.score || b.payout - a.payout || b.staked - a.staked)));
export async function createPrediction(uid, { ownerName = '', scheduleId = '', pickTeamId, stake } = {}) {
  if (!uid || !pickTeamId || !(Number(stake) > 0)) throw new Error('Pick a team and a stake.');
  const { id } = await act('kocPlaceBet', { scheduleId, pickTeamId, stake, ownerName });
  return (await call('kocWallet')).predictions[id];
}
export const increasePrediction = async (uid, prediction, addStake) => (await act('kocIncreaseBet', { predictionId: prediction?.id, add: addStake })).stake;
export const changePredictionPick = async (uid, prediction, newPickTeamId) => (await act('kocChangePick', { predictionId: prediction?.id, pickTeamId: newPickTeamId })).pickName;
export const settleOpenPredictions = async () => 0;   // the server settles a bet when its result is saved

/* ── RewardsService ───────────────────────────────────────────────────── */
export const REWARDS_CATALOG = [
  { id: 'xp-boost', icon: '⚡', name: 'XP Boost', desc: '+150 XP added to your profile instantly', cost: 200, kind: 'xp', xp: 150 },
  { id: 'profile-frame-gold', icon: '🖼️', name: 'Gold Profile Frame', desc: 'A gold frame around your player avatar', cost: 500, kind: 'cosmetic' },
  { id: 'name-highlight', icon: '✨', name: 'Name Highlight', desc: 'Your name glows on leaderboards', cost: 400, kind: 'cosmetic' },
  { id: 'badge-supporter', icon: '💎', name: 'Supporter Badge', desc: 'Show your support with a permanent badge', cost: 300, kind: 'badge', badgeId: 'supporter' },
  { id: 'mystery-box', icon: '🎁', name: 'Mystery Box', desc: 'Random 50–300 coins back — feeling lucky?', cost: 250, kind: 'mystery' }
];
export const subscribeRedemptions = (uid, callback) => (uid ? subscribe(() => call('kocWallet'), w => callback(newest(Object.entries(w.redemptions || {}).map(([id, r]) => ({ id, ...r }))))) : () => {});
export const redeemReward = async (uid, reward) => { if (!uid || !reward) throw new Error('Invalid reward.'); return act('kocRedeem', { rewardId: reward.id }); };

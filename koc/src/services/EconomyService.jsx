import { onValue, push, ref, runTransaction, serverTimestamp, update } from 'firebase/database';

import { db } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';

/**
 * Virtual-coin economy + XP/level progression.
 *
 * NOTE ON INTEGRITY: with no trusted server (Cloud Functions), balances are
 * mutated client-side under the app's existing auth!=null trust model. Every
 * change is atomic (runTransaction) and written to an append-only ledger for
 * auditability, but true tamper-proofing requires moving these mutations to
 * Cloud Functions — see docs/onboarding-phase1.md (hardening).
 */

const WALLET_TX_PATH = 'walletTransactions';

/* ── Level curve ─────────────────────────────────────────────────────── */
export function levelForXp(xp) { return Math.floor(Math.sqrt(Math.max(0, xp || 0) / 100)) + 1; }
export function xpForLevel(level) { return Math.pow(Math.max(1, level) - 1, 2) * 100; }
export function levelProgress(xp) {
  const level = levelForXp(xp);
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const pct = next > base ? Math.min(100, Math.round(((xp - base) / (next - base)) * 100)) : 100;
  return { level, base, next, pct, toNext: Math.max(0, next - (xp || 0)) };
}

/* ── Ledger ──────────────────────────────────────────────────────────── */
async function writeLedger(uid, entry) {
  await push(ref(db, `${WALLET_TX_PATH}/${uid}`), { ...entry, at: Date.now(), ts: serverTimestamp() });
}

export function subscribeWallet(uid, callback) {
  if (!uid) return () => {};
  return onValue(ref(db, `${WALLET_TX_PATH}/${uid}`), (snap) => {
    const val = snap.val() || {};
    const list = Object.entries(val).map(([id, t]) => ({ id, ...t })).sort((a, b) => (b.at || 0) - (a.at || 0));
    callback(list);
  });
}

/* ── Coins ───────────────────────────────────────────────────────────── */
export async function awardCoins(uid, amount, reason, meta = {}) {
  const amt = Math.round(Number(amount) || 0);
  if (!uid || amt <= 0) return;
  const coinsRef = ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}/coins`);
  await runTransaction(coinsRef, (cur) => (Number(cur) || 0) + amt);
  await update(ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}`), { updatedAt: Date.now() });
  await writeLedger(uid, { type: 'credit', amount: amt, reason, ...meta });
}

// Atomically spend coins; throws 'INSUFFICIENT' if the balance would go negative.
export async function spendCoins(uid, amount, reason, meta = {}) {
  const amt = Math.round(Number(amount) || 0);
  if (!uid || amt <= 0) return;
  const coinsRef = ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}/coins`);
  const res = await runTransaction(coinsRef, (cur) => {
    const bal = Number(cur) || 0;
    if (bal < amt) return; // abort → committed:false
    return bal - amt;
  });
  if (!res.committed) throw new Error('INSUFFICIENT');
  await update(ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}`), { updatedAt: Date.now() });
  await writeLedger(uid, { type: 'debit', amount: amt, reason, ...meta });
}

/* ── XP / levels / badges ────────────────────────────────────────────── */
export async function awardXp(uid, amount, reason) {
  const amt = Math.round(Number(amount) || 0);
  if (!uid || amt <= 0) return { leveledUp: false };
  const xpRef = ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}/xp`);
  let before = 0, after = 0;
  await runTransaction(xpRef, (cur) => { before = Number(cur) || 0; after = before + amt; return after; });
  const prevLevel = levelForXp(before);
  const newLevel = levelForXp(after);
  const leveledUp = newLevel > prevLevel;
  await update(ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}`), { level: newLevel, updatedAt: Date.now() });
  await writeLedger(uid, { type: 'xp', amount: amt, reason });
  if (leveledUp) {
    // Level-up coin reward keeps the loop rewarding.
    await awardCoins(uid, newLevel * 50, `Reached level ${newLevel}`, { kind: 'levelup' });
  }
  return { leveledUp, newLevel };
}

export async function awardBadge(uid, badgeId, label) {
  if (!uid || !badgeId) return;
  await update(ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}/badges`), { [badgeId]: { label: label || badgeId, at: Date.now() } });
}

/* ── Daily check-in ──────────────────────────────────────────────────── */
const DAY_MS = 24 * 60 * 60 * 1000;
export function canClaimDaily(master) {
  return !master?.lastBonusAt || (Date.now() - master.lastBonusAt) >= DAY_MS;
}
export async function claimDailyBonus(uid, master) {
  if (!uid || !canClaimDaily(master)) return { claimed: false };
  await update(ref(db, `${ACCOUNT_PATHS.masterUsers}/${uid}`), { lastBonusAt: Date.now(), updatedAt: Date.now() });
  await awardCoins(uid, 50, 'Daily check-in', { kind: 'daily' });
  await awardXp(uid, 10, 'Daily check-in');
  return { claimed: true, coins: 50, xp: 10 };
}

export { WALLET_TX_PATH };

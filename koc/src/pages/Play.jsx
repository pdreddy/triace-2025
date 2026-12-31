import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import useAppStore, { selectMatches, selectTeams } from '../store/appStore';
import { canClaimDaily, claimDailyBonus, levelProgress, subscribeWallet } from '../services/EconomyService';
import { REWARDS_CATALOG, redeemReward, subscribeRedemptions } from '../services/RewardsService';
import { createPrediction, increasePrediction, changePredictionPick, isBettingLocked, subscribePredictions } from '../services/PredictionService';

function fmtTime(ts) {
  if (!ts) return '';
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export default function Play() {
  const navigate = useNavigate();
  const { account, masterUser, authReady, isSignedIn } = useUserAccount();
  const teams = useAppStore(selectTeams);
  const matches = useAppStore(selectMatches);

  const [ledger, setLedger] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState('');

  const uid = account?.uid;
  const coins = masterUser?.coins ?? 0;
  const prog = levelProgress(masterUser?.xp ?? 0);
  const badges = Object.entries(masterUser?.badges || {});

  useEffect(() => { if (authReady && !isSignedIn) navigate('/signup', { replace: true }); }, [authReady, isSignedIn, navigate]);

  useEffect(() => {
    if (!uid) return undefined;
    const u1 = subscribeWallet(uid, setLedger);
    const u2 = subscribeRedemptions(uid, setRedemptions);
    const u3 = subscribePredictions(uid, setPredictions);
    return () => { u1(); u2(); u3(); };
  }, [uid]);

  // Settlement runs app-wide via <PredictionSettler /> so bets resolve from any
  // page the moment the result lands — no need to duplicate it here.

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3200); };

  const doDaily = async () => {
    setBusy('daily');
    try { const r = await claimDailyBonus(uid, masterUser); flash(r.claimed ? `+${r.coins} coins, +${r.xp} XP!` : 'Come back tomorrow for more.'); }
    catch { flash('Could not claim right now.'); }
    finally { setBusy(''); }
  };

  const doRedeem = async (reward) => {
    if (coins < reward.cost) return flash('Not enough coins for that yet.');
    setBusy(reward.id);
    try { const out = await redeemReward(uid, reward); flash(out.payout ? `Mystery box: +${out.payout} coins!` : `Redeemed ${reward.name}!`); }
    catch (e) { flash(e?.message === 'INSUFFICIENT' ? 'Not enough coins.' : 'Redeem failed.'); }
    finally { setBusy(''); }
  };

  const teamList = useMemo(() => Object.values(teams || {}).sort((a, b) => (a.gradient || 0) - (b.gradient || 0)), [teams]);
  const [t1, setT1] = useState('');
  const [t2, setT2] = useState('');
  const [pick, setPick] = useState('');
  const [stake, setStake] = useState(50);

  const doPredict = async () => {
    if (!t1 || !t2 || t1 === t2) return flash('Pick two different teams.');
    if (!pick) return flash('Pick who wins.');
    if (coins < stake) return flash('Not enough coins to stake.');
    setBusy('predict');
    try {
      await createPrediction(uid, {
        t1Id: t1, t1Name: teams[t1]?.name, t2Id: t2, t2Name: teams[t2]?.name, pickTeamId: pick, stake: Number(stake)
      });
      flash(`Prediction placed — ${Number(stake) * 2} coins if you win!`);
      setPick('');
    } catch (e) { flash(e?.message === 'INSUFFICIENT' ? 'Not enough coins.' : 'Could not place prediction.'); }
    finally { setBusy(''); }
  };

  const doIncrease = async (p) => {
    const input = window.prompt(`Add how many coins to your ${p.stake} stake on ${p.pickName}? (before match time)`, '50');
    if (input == null) return;
    const add = Math.round(Number(input) || 0);
    if (add <= 0) return flash('Enter a positive amount.');
    if (coins < add) return flash('Not enough coins.');
    setBusy(p.id);
    try { const s = await increasePrediction(uid, p, add); flash(`Bet increased to ${s} — ${s * 2} to win!`); }
    catch (e) { flash(e?.message === 'INSUFFICIENT' ? 'Not enough coins.' : (e?.message || 'Could not increase bet.')); }
    finally { setBusy(''); }
  };
  const doChangePick = async (p) => {
    const other = p.pickTeamId === p.t1Id ? p.t2Id : p.t1Id;
    setBusy(p.id);
    try { const nm = await changePredictionPick(uid, p, other); flash(`Pick changed to ${nm}.`); }
    catch (e) { flash(e?.message || 'Could not change pick.'); }
    finally { setBusy(''); }
  };

  if (!authReady) {
    return <main className="container play-shell" data-testid="play-page"><div className="card"><div className="ob-skeleton" /><div className="ob-skeleton short" /></div></main>;
  }

  return (
    <main className="container play-shell" data-testid="play-page">
      <header className="page-title play-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Play &amp; earn</span>
          <h1>Your Arena</h1>
          <p>Coins, levels, rewards, and predictions — all in one place.</p>
        </div>
        <div className="play-wallet" aria-hidden="true">
          <span className="play-wallet-coins">🪙 {coins.toLocaleString()}</span>
          <span className="play-wallet-label">coins</span>
        </div>
      </header>

      {/* Level + daily */}
      <section className="card play-level">
        <div className="play-level-top">
          <div className="play-level-badge">Lv {prog.level}</div>
          <div className="play-level-bar-wrap">
            <div className="play-level-bar"><div className="play-level-fill" style={{ width: `${prog.pct}%` }} /></div>
            <span className="play-level-meta">{masterUser?.xp ?? 0} XP · {prog.toNext} to level {prog.level + 1}</span>
          </div>
          <button className="btn small" onClick={doDaily} disabled={busy === 'daily' || !canClaimDaily(masterUser)} data-testid="daily-btn">
            {canClaimDaily(masterUser) ? 'Daily +50' : 'Claimed ✓'}
          </button>
        </div>
        {badges.length > 0 && (
          <div className="play-badges">
            {badges.map(([id, b]) => <span key={id} className="play-badge" title={b?.label || id}>🏅 {b?.label || id}</span>)}
          </div>
        )}
      </section>

      {/* Rewards store */}
      <div className="rl-sec-head"><h2>Rewards store</h2><div className="ln" /></div>
      <section className="play-rewards" data-testid="rewards-store">
        {REWARDS_CATALOG.map((r) => (
          <div className="play-reward" key={r.id}>
            <span className="play-reward-icon" aria-hidden="true">{r.icon}</span>
            <div className="play-reward-copy">
              <span className="play-reward-name">{r.name}</span>
              <span className="play-reward-desc">{r.desc}</span>
            </div>
            <button className="btn small" disabled={busy === r.id || coins < r.cost} onClick={() => doRedeem(r)} data-testid={`redeem-${r.id}`}>
              🪙 {r.cost}
            </button>
          </div>
        ))}
      </section>

      {/* Predictions */}
      <div className="rl-sec-head"><h2>Predictions</h2><div className="ln" /></div>
      <section className="card play-predict" data-testid="predictions">
        <div className="play-predict-form">
          <select className="input" value={t1} onChange={(e) => { setT1(e.target.value); if (pick === t2) setPick(''); }} aria-label="Team 1">
            <option value="">Team A…</option>
            {teamList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <span className="play-vs">vs</span>
          <select className="input" value={t2} onChange={(e) => { setT2(e.target.value); if (pick === t1) setPick(''); }} aria-label="Team 2">
            <option value="">Team B…</option>
            {teamList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        {t1 && t2 && t1 !== t2 && (
          <div className="play-predict-pick">
            <span>Who wins?</span>
            <button className={`btn small ${pick === t1 ? '' : 'ghost'}`} onClick={() => setPick(t1)}>{teams[t1]?.name}</button>
            <button className={`btn small ${pick === t2 ? '' : 'ghost'}`} onClick={() => setPick(t2)}>{teams[t2]?.name}</button>
          </div>
        )}
        <div className="play-predict-stake">
          <label>Stake <input className="input" type="number" min="10" step="10" value={stake} onChange={(e) => setStake(e.target.value)} /></label>
          <button className="btn" onClick={doPredict} disabled={busy === 'predict'} data-testid="predict-btn">Place ({Number(stake) * 2} to win)</button>
        </div>
        {predictions.length > 0 && (
          <div className="play-predict-list">
            {predictions.slice(0, 8).map((p) => (
              <div className={`play-predict-item ${p.status}`} key={p.id}>
                <span className="play-predict-teams">{p.t1Name} vs {p.t2Name}</span>
                <span className="play-predict-pickname">Pick: {p.pickName}</span>
                <span className={`play-predict-status ${p.status}`}>{p.status === 'open' ? `Staked ${p.stake}` : p.status === 'won' ? `Won +${p.payout}` : 'Lost'}</span>
                {p.status === 'open' && (
                  isBettingLocked(p)
                    ? <span className="play-predict-locked" data-testid={`bet-locked-${p.id}`}>🔒 Locked</span>
                    : <span className="play-predict-actions">
                        <button type="button" className="btn small" disabled={busy === p.id} onClick={() => doIncrease(p)} data-testid={`bet-increase-${p.id}`}>Increase</button>
                        <button type="button" className="btn small ghost" disabled={busy === p.id} onClick={() => doChangePick(p)} data-testid={`bet-change-${p.id}`}>Switch pick</button>
                      </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* History */}
      <div className="rl-sec-head"><h2>Recent activity</h2><div className="ln" /></div>
      <section className="card play-history" data-testid="wallet-history">
        {ledger.length === 0 && redemptions.length === 0
          ? <p className="hint">No activity yet — claim your daily bonus or make a prediction to get started.</p>
          : ledger.slice(0, 12).map((t) => (
            <div className="play-tx" key={t.id}>
              <span className={`play-tx-amt ${t.type}`}>{t.type === 'debit' ? '−' : t.type === 'xp' ? '' : '+'}{t.type === 'xp' ? `${t.amount} XP` : `🪙 ${t.amount}`}</span>
              <span className="play-tx-reason">{t.reason}</span>
              <span className="play-tx-time">{fmtTime(t.at)}</span>
            </div>
          ))}
      </section>

      {toast && <div className="acx-toast" role="status">{toast}</div>}
    </main>
  );
}

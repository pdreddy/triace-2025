import React, { useEffect, useMemo, useState } from 'react';
import { subscribeAllPredictions, subscribePredictionLeaderboard } from '../services/PredictionService';
import { formatDate, pairKey } from './home/captainHelpers';

function BettingMatchRow({ group, isOpen, onToggle }) {
  const t1Bets = group.bets.filter(b => b.pickTeamId === group.t1Id);
  const t2Bets = group.bets.filter(b => b.pickTeamId === group.t2Id);
  return (
    <div className={`completed-match-row${isOpen ? ' open' : ''}`} data-testid={`betting-match-${group.key}`}>
      <button type="button" onClick={onToggle} className="completed-match-row-toggle">
        <span className="completed-match-row-caret" aria-hidden="true">{isOpen ? '▼' : '▶'}</span>
        <div className="completed-match-row-copy">
          <div className="completed-match-row-meta">Round {group.round || '—'} · {formatDate(group.fixtureDate)} · {group.fixtureTime || 'TBD'}</div>
          <div className="completed-match-row-teams">{group.t1Name || 'Team 1'} <span className="vs">vs</span> {group.t2Name || 'Team 2'}</div>
        </div>
        <span className="tag" data-testid={`betting-match-counts-${group.key}`}>{t1Bets.length} vs {t2Bets.length}</span>
      </button>
      {isOpen && (
        <div className="completed-match-row-body">
          <div className="rl-grid">
            <div>
              <strong>{group.t1Name || 'Team 1'} · {t1Bets.length} bet{t1Bets.length === 1 ? '' : 's'}</strong>
              {t1Bets.length === 0
                ? <p className="hint">No bets yet.</p>
                : t1Bets.map(b => (
                    <div className="rl-item" key={`${b.uid}-${b.id}`} data-testid={`betting-bettor-${b.uid}-${b.id}`}>
                      <span>{b.ownerName || 'Player'}</span>
                      <span>🪙 {Number(b.stake || 0).toLocaleString()}</span>
                    </div>
                  ))}
            </div>
            <div>
              <strong>{group.t2Name || 'Team 2'} · {t2Bets.length} bet{t2Bets.length === 1 ? '' : 's'}</strong>
              {t2Bets.length === 0
                ? <p className="hint">No bets yet.</p>
                : t2Bets.map(b => (
                    <div className="rl-item" key={`${b.uid}-${b.id}`} data-testid={`betting-bettor-${b.uid}-${b.id}`}>
                      <span>{b.ownerName || 'Player'}</span>
                      <span>🪙 {Number(b.stake || 0).toLocaleString()}</span>
                    </div>
                  ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

export default function BettingDashboard() {
  const [predictions, setPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [expanded, setExpanded] = useState({});

  useEffect(() => subscribeAllPredictions(setPredictions), []);
  useEffect(() => subscribePredictionLeaderboard(setLeaderboard), []);

  const topWinners = useMemo(() => (
    (leaderboard || []).filter(row => row.payout > 0).slice().sort((a, b) => b.payout - a.payout).slice(0, 10)
  ), [leaderboard]);

  const matchGroups = useMemo(() => {
    const map = new Map();
    (predictions || []).forEach(p => {
      const key = p.scheduleId || pairKey(p.t1Id, p.t2Id);
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, {
          key, t1Id: p.t1Id, t1Name: p.t1Name, t2Id: p.t2Id, t2Name: p.t2Name,
          round: p.round, fixtureDate: p.fixtureDate, fixtureTime: p.fixtureTime, bets: []
        });
      }
      map.get(key).bets.push(p);
    });
    return Array.from(map.values()).sort((a, b) => String(b.fixtureDate || '').localeCompare(String(a.fixtureDate || '')));
  }, [predictions]);

  const toggle = (key) => setExpanded(e => ({ ...e, [key]: !e[key] }));

  return (
    <main className="container betting-dashboard-page court-mode" data-testid="betting-dashboard-page">
      <div className="page-title">
        <h1>Betting Dashboard</h1>
        <p>See who's betting on each match, and this week's top coin winners — public, no sign-in required.</p>
      </div>

      <section className="card" data-testid="betting-top-winners">
        <h2>Top Coin Winners</h2>
        {topWinners.length === 0 ? (
          <p className="muted center">No settled winning bets yet.</p>
        ) : (
          <div className="rl-grid">
            {topWinners.map((row, idx) => (
              <div className="rl-item" key={row.uid} data-testid={`betting-winner-${row.uid}`}>
                <span className="rl-ic" aria-hidden="true">{MEDALS[idx] || `#${idx + 1}`}</span>
                <div>
                  <div className="rl-lbl">{row.name}</div>
                  <div className="rl-val">{row.won} won · 🪙 {row.payout.toLocaleString()} coins won</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" data-testid="betting-matches-list">
        <h2>Match Betting Activity</h2>
        {matchGroups.length === 0 ? (
          <p className="muted center">No bets placed yet.</p>
        ) : matchGroups.map(group => (
          <BettingMatchRow key={group.key} group={group} isOpen={!!expanded[group.key]} onToggle={() => toggle(group.key)} />
        ))}
      </section>
    </main>
  );
}

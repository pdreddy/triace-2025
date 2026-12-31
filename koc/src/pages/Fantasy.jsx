import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import useAppStore, { selectMatches, selectTeams } from '../store/appStore';
import { buildRosterIndex } from '../services/ClaimService';
import { MAX_PICKS, leaderboard, saveFantasyTeam, subscribeFantasyTeams } from '../services/FantasyService';

export default function Fantasy() {
  const navigate = useNavigate();
  const { account, masterUser, authReady, isSignedIn } = useUserAccount();
  const teams = useAppStore(selectTeams);
  const matches = useAppStore(selectMatches);
  const [name, setName] = useState('My Fantasy Team');
  const [picks, setPicks] = useState([]);
  const [q, setQ] = useState('');
  const [allTeams, setAllTeams] = useState([]);
  const [toast, setToast] = useState('');
  const uid = account?.uid;

  useEffect(() => { if (authReady && !isSignedIn) navigate('/signup', { replace: true }); }, [authReady, isSignedIn, navigate]);
  useEffect(() => subscribeFantasyTeams(setAllTeams), []);

  const roster = useMemo(() => buildRosterIndex(teams), [teams]);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return roster.filter((r) => !t || r.normalized.includes(t)).slice(0, 30);
  }, [roster, q]);
  const board = useMemo(() => leaderboard(allTeams, matches), [allTeams, matches]);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const toggle = (playerName) => {
    setPicks((p) => p.includes(playerName) ? p.filter((n) => n !== playerName) : (p.length >= MAX_PICKS ? p : [...p, playerName]));
  };

  const save = async () => {
    try { await saveFantasyTeam(uid, masterUser, name, picks); flash('Fantasy team saved!'); }
    catch (e) { flash(e.message); }
  };

  return (
    <main className="container social-shell" data-testid="fantasy-page">
      <header className="page-title social-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Fantasy</span>
          <h1>Fantasy League</h1>
          <p>Draft up to {MAX_PICKS} players — earn points from their real wins.</p>
        </div>
      </header>

      <section className="card">
        <h2>Your team</h2>
        <div className="acx-control-row"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Team name" /></div>
        <div className="fan-picks">
          {picks.length === 0 && <span className="hint">No players picked yet.</span>}
          {picks.map((p) => <button key={p} className="fan-pick" onClick={() => toggle(p)}>{p} ✕</button>)}
        </div>
        <input className="input fan-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search league players…" data-testid="fantasy-search" />
        <div className="fan-roster">
          {filtered.map((r) => {
            const picked = picks.includes(r.name);
            return (
              <button key={r.rosterKey} className={`fan-roster-item${picked ? ' picked' : ''}`} onClick={() => toggle(r.name)} disabled={!picked && picks.length >= MAX_PICKS}>
                <span>{r.name}</span><span className="fan-roster-team">{r.teamAbbr}</span>
              </button>
            );
          })}
        </div>
        <button className="btn fantasy-save-action mobile-sticky-action" onClick={save} disabled={picks.length === 0} data-testid="save-fantasy">Save team ({picks.length}/{MAX_PICKS})</button>
      </section>

      <div className="rl-sec-head"><h2>Leaderboard</h2><div className="ln" /></div>
      <section className="card social-list" data-testid="fantasy-leaderboard">
        {board.length === 0 && <p className="hint">No fantasy teams yet — be the first to draft.</p>}
        {board.map((t, i) => (
          <div className="fan-board-row" key={t.uid}>
            <span className="fan-rank">{i + 1}</span>
            <span className="fan-board-name">{t.name}<em>{t.owner}</em></span>
            <span className="fan-points">{t.points} pts</span>
          </div>
        ))}
      </section>

      {toast && <div className="acx-toast" role="status">{toast}</div>}
    </main>
  );
}

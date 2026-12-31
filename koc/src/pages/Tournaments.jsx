import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import { useAuth } from '../contexts/AuthContext';
import { ROLES, hasRole } from '../utils/roles';
import { buildBracket, createTournament, generateBracket, joinTournament, leaveTournament, subscribeTournaments } from '../services/TournamentService';

export default function Tournaments() {
  const navigate = useNavigate();
  const { account, masterUser, authReady, isSignedIn } = useUserAccount();
  const { session } = useAuth();
  const isAdmin = hasRole(session, [ROLES.ADMIN, ROLES.SUPER_ADMIN]);
  const [tournaments, setTournaments] = useState([]);
  const [name, setName] = useState('');
  const [toast, setToast] = useState('');
  const uid = account?.uid;

  useEffect(() => { if (authReady && !isSignedIn && !isAdmin) navigate('/signup', { replace: true }); }, [authReady, isSignedIn, isAdmin, navigate]);
  useEffect(() => subscribeTournaments(setTournaments), []);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const create = async () => { try { await createTournament(session, { name }); setName(''); flash('Tournament created.'); } catch (e) { flash(e.message); } };

  return (
    <main className="container social-shell" data-testid="tournaments-page">
      <header className="page-title social-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Compete</span>
          <h1>Tournaments</h1>
          <p>{tournaments.length ? `${tournaments.length} event${tournaments.length === 1 ? '' : 's'}` : 'Knockout events for KOC members.'}</p>
        </div>
      </header>

      {isAdmin && (
        <section className="card acx-section">
          <h2>Create tournament</h2>
          <div className="acx-control-row">
            <input className="input" placeholder="Tournament name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn small" onClick={create} data-testid="create-tournament">Create</button>
          </div>
        </section>
      )}

      {tournaments.length === 0 && <section className="card"><p className="hint">No tournaments yet.</p></section>}

      {tournaments.map((t) => {
        const parts = Object.values(t.participants || {});
        const joined = uid && t.participants && t.participants[uid];
        const rounds = t.bracket || (parts.length > 1 ? buildBracket(t.participants) : []);
        return (
          <section className="card tour-card" key={t.id} data-testid={`tournament-${t.id}`}>
            <div className="tour-head">
              <div>
                <h2>{t.name}</h2>
                <span className="tour-meta">{t.format} · {parts.length} entrants · <span className={`acx-status ${t.status === 'open' ? 'pending' : 'approved'}`}>{t.status}</span></span>
              </div>
              <div className="tour-actions">
                {isSignedIn && (joined
                  ? <button className="btn small ghost" onClick={() => leaveTournament(t.id, uid)}>Leave</button>
                  : <button className="btn small" onClick={() => joinTournament(t.id, uid, masterUser)} data-testid={`join-${t.id}`}>Join</button>)}
                {isAdmin && parts.length > 1 && <button className="btn small" onClick={() => generateBracket(t.id, t.participants, session)}>Generate bracket</button>}
              </div>
            </div>
            {parts.length > 0 && (
              <div className="tour-entrants">{parts.slice().sort((a, b) => (b.seedRating || 0) - (a.seedRating || 0)).map((p) => (
                <span key={p.uid} className="tour-chip">{p.name}{p.seedRating ? ` · ${p.seedRating}` : ''}</span>
              ))}</div>
            )}
            {rounds.length > 0 && (
              <div className="tour-bracket">
                {rounds.map((round, ri) => (
                  <div className="tour-round" key={ri}>
                    <span className="tour-round-label">{round.length === 1 ? 'Final' : `Round ${ri + 1}`}</span>
                    {round.map((m, mi) => (
                      <div className="tour-match" key={mi}>
                        <span>{m.a?.name || 'TBD'}</span>
                        <span>{m.b?.name || (m.a ? 'Bye' : 'TBD')}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}

      {toast && <div className="acx-toast" role="status">{toast}</div>}
    </main>
  );
}

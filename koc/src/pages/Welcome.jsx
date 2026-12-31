import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function Welcome() {
  const navigate = useNavigate();

  return (
    <main className="welcome-shell" data-testid="welcome-page">
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-brand-row" aria-label="KOC and PPRC">
          <img src="/koc/logos/koc-logo.svg" alt="KOC" />
          <span>×</span>
          <img src="/koc/logos/pprc-logo.svg" alt="PPRC" />
        </div>
        <span className="welcome-kicker">KOC Tennis League Portal</span>
        <h1 id="welcome-title">Welcome — how are you joining today?</h1>
        <p className="welcome-value-prop">See your matchups, submit lineups, and log scores in seconds.</p>
        <p>
          Pick the path that matches you. Players can sign in, register, or claim their profile;
          captains can use their team password to reach lineup and score tools.
        </p>

        <div className="welcome-choice-grid" role="list">
          <article className="welcome-choice-card player" role="listitem">
            <span className="welcome-choice-icon" aria-hidden="true">🎾</span>
            <div className="welcome-choice-copy">
              <span className="welcome-choice-label">Player</span>
              <h2>Player account</h2>
              <p>Create or sign in to your personal profile, claim roster history, rankings, friends, and tournaments.</p>
            </div>
            <div className="welcome-choice-actions">
              <button type="button" className="welcome-primary" onClick={() => navigate('/signup?mode=signin')} data-testid="welcome-player-signin">
                Player sign in
              </button>
              <button type="button" className="welcome-secondary" onClick={() => navigate('/signup')} data-testid="welcome-player-signup">
                Create / claim profile
              </button>
            </div>
          </article>

          <article className="welcome-choice-card captain" role="listitem">
            <span className="welcome-choice-icon" aria-hidden="true">🏆</span>
            <div className="welcome-choice-copy">
              <span className="welcome-choice-label">Captain</span>
              <h2>Captain or admin</h2>
              <p>Use captain team access for lineups and score entry, or admin access for operations and claims.</p>
            </div>
            <div className="welcome-choice-actions">
              <button type="button" className="welcome-primary" onClick={() => navigate('/login')} data-testid="welcome-captain-login">
                Captain / admin login
              </button>
              <button type="button" className="welcome-secondary" onClick={() => navigate('/login?mode=admin')} data-testid="welcome-admin-login">
                Admin login
              </button>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}

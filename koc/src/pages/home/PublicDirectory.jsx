import React from 'react';
import { Link } from 'react-router-dom';

const PUBLIC_HOME_GROUPS = [
  {
    label: 'Compete',
    links: [
      { to: '/teams', icon: '👥', title: 'Teams', desc: 'Rosters, captains, and team groups.' },
      { to: '/schedule', icon: '📅', title: 'Schedule', desc: 'Round fixtures, lineups, and scores when public.' },
      { to: '/standings', icon: '📊', title: 'Standings', desc: 'Group tables and qualification positions.' },
      { to: '/matchups', icon: '🎾', title: 'Matchups', desc: 'Player, singles, and doubles matchup stats.' }
    ]
  },
  {
    label: 'Rankings & Results',
    links: [
      { to: '/rankings', icon: '🏅', title: 'Rankings', desc: 'PTRX player index leaderboard.' },
      { to: '/players', icon: '🏆', title: 'League Players', desc: 'Browse PTRX index, win records, AI analytics, and recent form.' },
      { to: '/history', icon: '🏁', title: 'Match History', desc: 'Approved submitted match results.' },
      { to: '/betting', icon: '🪙', title: 'Betting Dashboard', desc: 'Who bet on each match, and the top coin winners.' }
    ]
  },
  {
    label: 'League Info',
    links: [
      { to: '/rules', icon: '📋', title: 'Rules', desc: 'League format, eligibility, and scoring rules.' }
    ]
  },
  {
    label: 'Account',
    links: [
      { to: '/login', icon: '🔐', title: 'Login', desc: 'Player account, captain team, and admin sign-in.' },
      { to: '/more', icon: '⋯', title: 'More', desc: 'Additional pages and account options.' }
    ]
  }
];

function PublicNavigationGrid() {
  return (
    <section className="card" data-testid="public-home-navigation">
      <h2 style={{ marginTop: 0 }}>League Navigation</h2>
      <p className="hint">Use the home page as the public hub for every league section.</p>
      {PUBLIC_HOME_GROUPS.map(group => (
        <div className="home-nav-group" key={group.label}>
          <div className="home-nav-group-label">{group.label}</div>
          <div className="public-home-grid">
            {group.links.map(link => (
              <Link
                key={link.to}
                to={link.to}
                className="home-nav-card"
                data-testid={`public-home-link-${link.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              >
                <span className="rl-ic" aria-hidden="true">{link.icon}</span>
                <span className="home-nav-copy">
                  <strong>{link.title}</strong>
                  <span className="hint">{link.desc}</span>
                </span>
                <span className="home-nav-arrow" aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export default function PublicDirectory() {
  return (
    <main className="container" data-testid="public-home-page">
      <div className="page-title">
        <h1>KOC3 / PPRC Tennis</h1>
        <p>Public landing page and league navigation hub for schedules, standings, ratings, and results.</p>
      </div>
      <PublicNavigationGrid />
    </main>
  );
}

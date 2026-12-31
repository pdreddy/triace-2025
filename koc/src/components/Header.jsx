import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useUserAccount } from '../contexts/UserAccountContext';
import { ROLES, hasRole, canViewAudit } from '../utils/roles';
import { samePath } from '../utils/navigation';
import { writeAuditLog } from '../services/AuditService';

const PRIMARY_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/teams', label: 'Teams' },
  { to: '/schedule', label: 'Schedule' },
  { to: '/standings', label: 'Standings' },
  { to: '/rules', label: 'Rules' },
  { to: '/more', label: 'More' }
];

const VIEW_PROMPT_KEY = 'koc_view_choice_pending';

// One-tap switch between a captain's team dashboard and their Player Home.
// Always available; never traps the captain in one view.
function CaptainViewToggle({ inCaptainView, onCaptain, onPlayer }) {
  return (
    <div className="cap-toggle" role="group" aria-label="Switch captain and player view" data-testid="captain-view-toggle">
      <button
        type="button"
        className={`cap-toggle-btn${inCaptainView ? ' active' : ''}`}
        aria-pressed={inCaptainView}
        onClick={onCaptain}
        data-testid="captain-view-captain"
      >Captain Dashboard</button>
      <button
        type="button"
        className={`cap-toggle-btn${!inCaptainView ? ' active' : ''}`}
        aria-pressed={!inCaptainView}
        onClick={onPlayer}
        data-testid="captain-view-player"
      >Player Home</button>
    </div>
  );
}

// Shown once per session right after a captain signs in — a gentle, dismissible
// choice, not a gate. The always-visible toggle handles every switch after this.
function CaptainViewPrompt({ teamName, onCaptain, onPlayer }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(VIEW_PROMPT_KEY)) setOpen(true);
    } catch {}
  }, []);
  const dismiss = () => {
    try { sessionStorage.removeItem(VIEW_PROMPT_KEY); } catch {}
    setOpen(false);
  };
  if (!open) return null;
  return (
    <div className="cap-prompt-backdrop" role="dialog" aria-modal="true" aria-label="Choose your view" data-testid="captain-view-prompt" onClick={dismiss}>
      <div className="cap-prompt" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="cap-prompt-x" aria-label="Close" onClick={dismiss}>×</button>
        <h3>View as Captain or Player Home?</h3>
        <p>You captain <strong>{teamName}</strong>. Pick where to start — you can switch anytime from the top bar.</p>
        <div className="cap-prompt-actions">
          <button type="button" className="btn" data-testid="captain-prompt-captain" onClick={() => { dismiss(); onCaptain(); }}>Captain Dashboard</button>
          <button type="button" className="btn ghost" data-testid="captain-prompt-player" onClick={() => { dismiss(); onPlayer(); }}>Player Home</button>
        </div>
      </div>
    </div>
  );
}

const THEME_KEY = 'koc_theme';

// Explicit light/dark toggle for the flat "Court mode" pages (Matchups,
// Rankings, Standings, Schedule, Admin, Score Entry, Teams). Not tied to
// OS color-scheme -- a deliberate choice for outdoor/bright-light use,
// persisted across visits.
function DayCourtToggle() {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) || 'night'; } catch { return 'night'; }
  });
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }, [theme]);
  const isDay = theme === 'day';
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => setTheme(isDay ? 'night' : 'day')}
      aria-label={isDay ? 'Switch to Night Court (dark theme)' : 'Switch to Day Court (light theme)'}
      title={isDay ? 'Day Court' : 'Night Court'}
      data-testid="theme-toggle"
    >
      {isDay ? '☀️' : '🌙'}
    </button>
  );
}

export default function AppHeader() {
  const { session, logout, loginTeam } = useAuth();
  const { account, masterUser, isSignedIn, authReady, logout: logoutAccount } = useUserAccount();
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = samePath(location.pathname, '/');
  const isPlayerHome = samePath(location.pathname, '/more') && isSignedIn && hasRole(session, [ROLES.GUEST]);
  const homeTarget = isSignedIn && hasRole(session, [ROLES.GUEST]) ? '/more' : '/';
  const preventCurrentPageNavigation = (event, targetPath) => {
    if (samePath(location.pathname, targetPath)) event.preventDefault();
  };
  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(homeTarget);
  };
  const handleLogout = async () => {
    const currentSession = session;
    if (isSignedIn) await logoutAccount();
    if (!hasRole(session, [ROLES.GUEST])) {
      logout();
      await writeAuditLog({ actionType: 'Logout', session: currentSession, targetType: currentSession?.teamId ? 'team' : 'user', targetId: currentSession?.teamId || currentSession?.userId || currentSession?.role }).catch(() => {});
    }
    navigate('/', { replace: true });
  };
  const memberName = masterUser?.displayName || masterUser?.fullName || account?.email || 'Member';
  const captainTeamId = masterUser?.captainTeamId;
  const captainTeamName = masterUser?.captainTeamName || 'Captain Team';
  const playerProfilePath = '/more';

  // A "captain account" is a signed-in player linked to a captain team. Its view
  // is toggled by adding/removing the (staff) captain session on top of the account.
  const isCaptainAccount = isSignedIn && !!captainTeamId;
  const inCaptainView = hasRole(session, [ROLES.CAPTAIN]);

  const switchToCaptain = () => {
    if (!captainTeamId) return;
    loginTeam(captainTeamId, captainTeamName);
    navigate('/', { replace: false });
  };
  const switchToPlayer = () => {
    if (inCaptainView) logout(); // drop the captain (staff) session; player stays signed in
    navigate(playerProfilePath, { replace: false });
  };

  const navLinks = (isSignedIn && hasRole(session, [ROLES.GUEST]))
    ? PRIMARY_LINKS.map(link => link.to === '/' ? { ...link, to: '/more' } : link).filter(link => link.to !== '/more' || link.label === 'Home')
    : PRIMARY_LINKS;
  return (
    <header className="app-header" data-testid="app-header">
      <div className="header-page-actions" aria-label="Page navigation">
        {/* Player Home is the PPRC app outside /koc, so this is a plain link, not the KOC router. */}
        <a href="/home" className="header-nav-btn all-formats" data-testid="header-all-formats" aria-label="All Formats">All Formats</a>
        {!isHome && !isPlayerHome && (
          <button type="button" className="header-nav-btn" onClick={goBack} data-testid="header-back-btn" aria-label="Go back">‹ Back</button>
        )}
        {!isHome && !isPlayerHome && (
          <Link to={homeTarget} className="header-nav-btn home" data-testid="header-home-btn" aria-label="Go home">⌂ Home</Link>
        )}
      </div>

      <Link to={homeTarget} className="brand" data-testid="header-home" aria-label="KOC3 home" onClick={event => preventCurrentPageNavigation(event, homeTarget)} aria-disabled={(isHome || isPlayerHome) ? 'true' : undefined}>
        <span className="header-logo-badge koc-mark" aria-hidden="true">
          <img src="/koc/logos/koc-logo.svg" alt="" className="header-logo-img" />
        </span>
        <span className="brand-copy">
          <span className="header-collab-wordmark">
            <strong>KOC3</strong>
            <span>×</span>
            <strong>PPRC</strong>
          </span>
          <small>Tennis League</small>
        </span>
        <span className="header-logo-badge pprc-mark" aria-hidden="true">
          <img src="/pprc-mark.webp" alt="" className="header-logo-img pprc-emblem" />
        </span>
      </Link>

      <nav className="top-nav" aria-label="Primary navigation">
        {[...navLinks, ...(canViewAudit(session) ? [{ to: '/audit', label: 'Audit' }] : [])].map(link => {
          const current = samePath(location.pathname, link.to);
          return (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => isActive ? 'active' : ''}
              onClick={event => preventCurrentPageNavigation(event, link.to)}
              aria-disabled={current ? 'true' : undefined}
            >
              {link.label}
            </NavLink>
          );
        })}
      </nav>

      <div className="header-actions">
        <DayCourtToggle />

        {hasRole(session, [ROLES.ADMIN, ROLES.SUPER_ADMIN]) && (
          <span className="user-pill" data-testid="user-pill">ADMIN</span>
        )}

        {/* Captain accounts get the always-visible one-tap switch. */}
        {isCaptainAccount && (
          <CaptainViewToggle inCaptainView={inCaptainView} onCaptain={switchToCaptain} onPlayer={switchToPlayer} />
        )}

        {/* Legacy team session with no linked account (kept working, not gated behind an account). */}
        {!isCaptainAccount && hasRole(session, [ROLES.CAPTAIN]) && (
          <span className="user-pill" data-testid="user-pill">{session.teamName}</span>
        )}

        {isSignedIn && hasRole(session, [ROLES.GUEST]) && (
          <Link to="/more" className="user-pill" data-testid="header-member-link">{memberName}</Link>
        )}
        {authReady && !isSignedIn && hasRole(session, [ROLES.GUEST]) && (
          <Link to="/login" className="user-pill" data-testid="header-login-link">LOGIN</Link>
        )}

        {(!hasRole(session, [ROLES.GUEST]) || isSignedIn) && (
          <button onClick={handleLogout} className="btn small ghost" data-testid="header-logout-btn">Logout</button>
        )}
      </div>

      {isCaptainAccount && (
        <CaptainViewPrompt teamName={captainTeamName} onCaptain={switchToCaptain} onPlayer={switchToPlayer} />
      )}
    </header>
  );
}

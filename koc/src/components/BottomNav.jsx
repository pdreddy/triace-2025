import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ROLES, hasRole, isAdminRole } from '../utils/roles';
import { samePath } from '../utils/navigation';
import { useUserAccount } from '../contexts/UserAccountContext';

export const BOTTOM_NAV_MAX = 6;

const PUBLIC_TABS = [
  { to: '/', label: 'Home', icon: '🏠', testid: 'nav-home' },
  { to: '/schedule', label: 'Schedule', icon: '📅', testid: 'nav-schedule' },
  { to: '/standings', label: 'Standings', icon: '📊', testid: 'nav-standings' },
  { to: '/rankings', label: 'Ranks', icon: '🏅', testid: 'nav-ranks' },
  { to: '/rules', label: 'Rules', icon: '📋', testid: 'nav-rules' },
  { to: '/more', label: 'More', icon: '⋯', testid: 'nav-more' }
];

const PLAYER_TABS = [
  { to: '/more', label: 'Home', icon: '🏠', testid: 'nav-player-home' },
  { to: '/schedule', label: 'Matches', icon: '📅', testid: 'nav-player-matches' },
  { to: '/play', label: 'Play', icon: '🪙', testid: 'nav-player-play' },
  { to: '/standings', label: 'Board', icon: '📊', testid: 'nav-player-board' }
];

const CAPTAIN_TABS = [
  { to: '/', label: 'Home', icon: '🏠', testid: 'nav-home' },
  { to: '/score', label: 'Score', icon: '✍️', testid: 'nav-score' },
  { to: '/schedule', label: 'Schedule', icon: '📅', testid: 'nav-schedule' },
  { to: '/standings', label: 'Standings', icon: '📊', testid: 'nav-standings' },
  { to: '/rankings', label: 'Ranks', icon: '🏅', testid: 'nav-ranks' },
  { to: '/more', label: 'More', icon: '⋯', testid: 'nav-more' }
];

export function getBottomNavTabs(session) {
  const tabs = hasRole(session, [ROLES.CAPTAIN]) || isAdminRole(session) ? CAPTAIN_TABS : PUBLIC_TABS;
  return tabs.slice(0, BOTTOM_NAV_MAX);
}


export default function BottomNav() {
  const { session } = useAuth();
  const { isSignedIn } = useUserAccount();
  const location = useLocation();
  const tabs = isSignedIn && hasRole(session, [ROLES.GUEST]) ? PLAYER_TABS : getBottomNavTabs(session);
  return (
    <nav className="bottom-nav" data-testid="bottom-nav" style={{ '--bottom-nav-count': tabs.length }}>
      {tabs.map(t => {
        const targetPath = String(t.to || '/').split('?')[0];
        const current = samePath(location.pathname, targetPath) || (t.testid === 'nav-player-home' && samePath(location.pathname, '/'));
        return (
          <NavLink
            key={t.testid}
            to={t.to}
            className={({ isActive }) => isActive ? 'active' : ''}
            data-testid={t.testid}
            onClick={event => { if (current) event.preventDefault(); }}
            aria-disabled={current ? 'true' : undefined}
          >
            <span className="ico">{t.icon}</span>
            <span>{t.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

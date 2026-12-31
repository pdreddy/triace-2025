import { Link, NavLink } from 'react-router-dom';
import { Icon } from '../components/Icons';
import { StatusPill } from './StatusPill.jsx';

import { useTheme, setTheme } from '../../triace/web/lib/theme.js';
function ThemeSwitch() {
  const night = useTheme() === 'dark';
  return <button className="chip-button theme-switch" aria-label={night?'Day theme':'Night theme'} onClick={()=>setTheme(night?'light':'dark')}>{night?'☀':'☾'}</button>;
}

function AppHeader({triace,module,accepted,path,user,service,connected,online,canInstall,install,loggingOut,logout}){return <>
      <header className="topbar">
        <div className="topbar-inner">
          {/* Each format keeps its own brand and tabs inside the shared PPRC header; All Formats is always one tap away. */}
          {triace
            ? <Link reloadDocument to="/triace/" className="brand" aria-label="Traice 2.0 home"><img src="/traice-tennis.webp" alt="" /><span>traice</span><b>2.0</b></Link>
            : <Link to="/home" className="brand pprc" aria-label="PPRC Player Home"><img src="/pprc-mark.webp" alt="" width="68" height="34" />{module === 'ladder' && <b>Ladder</b>}{module === 'koc' && <b>KOC</b>}</Link>}
          {module !== 'home' && <NavLink className="chip-button all-formats" to="/home" aria-label="All Formats"><Icon name="grid" size={16} /><span>All Formats</span></NavLink>}
          {triace && <nav aria-label="Main navigation" className="tabs">
            <NavLink to="/rules" end><Icon name="rules" /><span>Rules</span></NavLink>
            {accepted
              ? <NavLink to="/register"><Icon name="register" /><span>Register</span></NavLink>
              : <span className="nav-locked" aria-disabled="true" title="Read and agree to all rules first"><Icon name="lock" /><span>Register</span></span>}
            <NavLink to="/tiers"><Icon name="trophy" /><span>Tier list</span></NavLink>
            <NavLink to="/league" className={({ isActive }) => isActive || path.startsWith('/history') ? 'active' : undefined}><Icon name="calendar" /><span>League</span></NavLink>
            <NavLink to="/players"><Icon name="users" /><span>Players</span></NavLink>
            <NavLink to="/partners" aria-label="Find a partner"><Icon name="partner" /><span className="tab-long">Find a partner</span><span className="tab-short">Partner</span></NavLink>
            <NavLink to="/rankings"><Icon name="ladder" /><span>Rankings</span></NavLink>
            <NavLink to="/champions"><Icon name="trophy" /><span>Champions</span></NavLink>
            <NavLink className="admin-tab" to={user?.admin ? '/admin' : '/admin/login'}><Icon name="shield" /><span>Admin</span></NavLink>
          </nav>}
          {module === 'ladder' && <nav aria-label="Ladder navigation" className="tabs">
            <NavLink to="/ladder" end><Icon name="ladder" /><span>Ladder</span></NavLink>
            <NavLink to="/ladder/matches"><Icon name="ball" /><span>Matches</span></NavLink>
            <NavLink to="/ladder/activity"><Icon name="bolt" /><span>Activity</span></NavLink>
            <NavLink to="/ladder/rules"><Icon name="rules" /><span>Rules</span></NavLink>
            <NavLink to="/ladder/2026"><Icon name="trophy" /><span>2026</span></NavLink>
            {user?.admin && <NavLink to="/ladder/admin"><Icon name="shield" /><span>Admin</span></NavLink>}
          </nav>}
          <div className="topbar-actions">
            <ThemeSwitch /><StatusPill mode={service.mode} connected={connected} online={online} />
            {triace && <NavLink className="chip-button admin-chip" to={user?.admin ? '/admin' : '/admin/login'} aria-label="Admin"><Icon name="shield" size={16} /></NavLink>}
            {(user?.player || user?.captain || user?.admin) && <NavLink className="chip-button" to="/account" aria-label="My account"><Icon name="user" size={16} /><span>Account</span></NavLink>}
            {user?.player && <NavLink className="chip-button" to="/ladder/matches" aria-label="My ladder"><Icon name="user" size={16} /><span>My ladder</span></NavLink>}
            {!user?.player && !user?.admin && (triace || !user?.captain) && <NavLink className="chip-button" to={triace ? '/captain' : '/player-login'} aria-label={triace ? (user?.captain ? 'My team' : 'Captain sign in') : 'Sign in'}><Icon name="user" size={16} /><span>{triace ? (user?.captain ? 'My team' : 'Captain') : 'Sign in'}</span></NavLink>}
            {canInstall && <button type="button" className="chip-button" aria-label="Install app" onClick={install}><Icon name="download" size={16} /><span>Install app</span></button>}
            {(user?.admin || user?.captain || user?.player) && <button type="button" className="chip-button" aria-label="Sign out" disabled={loggingOut} onClick={logout}><Icon name="logout" size={16} /><span>{loggingOut ? 'Signing out…' : 'Sign out'}</span></button>}
          </div>
        </div>
      </header>
</>}

export { AppHeader };

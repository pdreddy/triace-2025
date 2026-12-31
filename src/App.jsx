import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { TournamentProvider, useTournament } from './hooks/useTournament';
import { RulesAccessProvider, useRulesAccess } from './hooks/useRulesAccess';
import { usePwa } from './hooks/usePwa';
import { Message } from './components/UI';
import { Icon } from './components/Icons';
import ThemeToggle from './components/ThemeToggle';
import { EarlyBirdBar } from './components/EarlyBird';
import { diagnose } from './services/diagnose.js';
import { MODULES, moduleForPath } from './features/modules.js';
import { LadderProvider } from '@ladder/web/LadderContext.jsx';
import AppLadderHost from './features/AppLadderHost';

const PlayerHome = lazy(() => import('./features/home/PlayerHome'));
const ComingSoon = lazy(() => import('./features/home/PlayerHome').then(m => ({ default: m.ComingSoon })));
const LadderLayout = lazy(() => import('@ladder/web/LadderLayout.jsx'));
const LadderStandings = lazy(() => import('@ladder/web/Standings.jsx'));
const LadderMatches = lazy(() => import('@ladder/web/Matches.jsx'));
const LadderActivity = lazy(() => import('@ladder/web/Activity.jsx'));
const LadderRules = lazy(() => import('@ladder/web/RulesPage.jsx'));
const LadderOrganizer = lazy(() => import('@ladder/web/Organizer.jsx'));
const Ladder2026 = lazy(() => import('@ladder/web/Ladder2026.jsx'));
const Rules = lazy(() => import('./pages/Rules'));
const RulesSeason = lazy(() => import('./pages/RulesSeason'));
const Schedule = lazy(() => import('./pages/Schedule'));
const Scoring = lazy(() => import('./pages/Scoring'));
const TriaceHome = lazy(() => import('./pages/TriaceHome'));
const Register = lazy(() => import('./pages/Register'));
const Tiers = lazy(() => import('./pages/Tiers'));
const Login = lazy(() => import('./pages/Login'));
const Admin = lazy(() => import('./pages/Admin'));
const League = lazy(() => import('./pages/League'));
const Team = lazy(() => import('./pages/Team'));
const Players = lazy(() => import('./pages/Players'));
const Player = lazy(() => import('./pages/Player'));
const History = lazy(() => import('./pages/History'));
const Champions = lazy(() => import('./pages/Champions'));
const CaptainLogin = lazy(() => import('./pages/CaptainLogin'));
const Partners = lazy(() => import('./pages/Partners'));
const Status = lazy(() => import('./pages/Status'));
const Pprc = lazy(() => import('./pages/Pprc'));
const Rankings = lazy(() => import('./pages/Rankings'));
const PprcPlayer = lazy(() => import('./pages/Pprc').then(m => ({ default: m.PprcPlayer })));

const FRIENDLY_ERROR = 'We can’t reach the tournament right now. Please check your connection and try again shortly.';
const SCREENS = { '/home': 'home', '/triace': 'triace-home', '/rules': 'season-rules', '/rules/register': 'rules', '/schedule': 'schedule', '/scoring': 'scoring', '/': 'home', '/register': 'register', '/tiers': 'tiers', '/league': 'league', '/players': 'players', '/champions': 'champions', '/partners': 'partners', '/admin/login': 'login', '/captain': 'login', '/player-login': 'login', '/admin': 'admin' };

function StatusPill({ mode, connected, online }) {
  const state = !online ? 'offline' : connected ? 'live' : 'connecting';
  const label = !online ? 'Offline' : connected ? (mode === 'Local demo' ? 'Demo · Live' : 'Live') : 'Connecting';
  return <span className={`status-pill ${state}`} title={mode}><i aria-hidden="true" />{label}</span>;
}

function NotFound() {
  return (
    <section className="page not-found">
      <Icon name="ball" size={56} />
      <h1>Out of <em>bounds.</em></h1>
      <p>That page isn’t on the court. Head back to the rules to get started.</p>
      <Link className="button" to="/triace">Back to TRIACE <Icon name="arrow" size={18} /></Link>
    </section>
  );
}

function Layout() {
  const { service, connected, error, user, savedAt } = useTournament();
  const { accepted } = useRulesAccess();
  const { canInstall, install, online, updated } = usePwa();
  const path = useLocation().pathname, module = moduleForPath(path), triace = module === 'triace', screen = SCREENS[path] || (module !== 'triace' ? module : (path.startsWith('/team/') ? 'team' : path.startsWith('/player/') ? 'player' : path.startsWith('/history') ? 'history' : 'other'));
  const [logoutError, setLogoutError] = useState(''), [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true); setLogoutError('');
    try { await service.logout(); } catch (e) { setLogoutError(e.message); } finally { setLoggingOut(false); }
  }
  const shownError = import.meta.env.DEV || !error ? error || logoutError : logoutError || FRIENDLY_ERROR;

  return (
    <div className={`app screen-${screen}`}>
      <header className={triace ? 'topbar triace-head' : 'topbar'}>
        <div className="topbar-inner">
          {/* Each format keeps its own brand and tabs inside the shared PPRC header; All Formats is always one tap away. */}
          {triace
            ? <Link to="/triace" className="brand" aria-label="TriAce home"><img src="/traice-tennis.webp" alt="" /><span>TriAce</span></Link>
            : <Link to="/home" className="brand pprc" aria-label="PPRC Player Home"><img src="/pprc-mark.webp" alt="" width="68" height="34" />{module === 'ladder' && <b>Ladder</b>}</Link>}
          {module !== 'home' && <NavLink className="chip-button all-formats" to="/home" aria-label="All Formats"><Icon name="grid" size={16} /><span>All Formats</span></NavLink>}
          {triace && <nav aria-label="Main navigation" className="tabs">
            <NavLink to="/triace" end><Icon name="home" /><span>Home</span></NavLink>
            <NavLink to="/rules"><Icon name="rules" /><span>Rules</span></NavLink>
            {accepted
              ? <NavLink to="/register"><Icon name="register" /><span>Register</span></NavLink>
              : <span className="nav-locked" aria-disabled="true" title="Read and agree to all rules first"><Icon name="lock" /><span>Register</span></span>}
            <NavLink to="/tiers"><Icon name="trophy" /><span>Tier list</span></NavLink>
            <NavLink to="/schedule"><Icon name="calendar" /><span>Schedule</span></NavLink>
            <NavLink to="/scoring"><Icon name="register" /><span>Enter score</span></NavLink>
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
            <StatusPill mode={service.mode} connected={connected} online={online} />
            <ThemeToggle />
            {triace && <NavLink className="chip-button admin-chip" to={user?.admin ? '/admin' : '/admin/login'} aria-label="Admin"><Icon name="shield" size={16} /></NavLink>}
            {user?.player && <NavLink className="chip-button" to="/ladder/matches" aria-label="My ladder"><Icon name="user" size={16} /><span>My ladder</span></NavLink>}
            {!user?.player && !user?.admin && (triace || !user?.captain) && <NavLink className="chip-button" to={triace ? '/captain' : '/player-login'} aria-label={triace ? (user?.captain ? 'My team' : 'Captain sign in') : 'Sign in'}><Icon name="user" size={16} /><span>{triace ? (user?.captain ? 'My team' : 'Captain') : 'Sign in'}</span></NavLink>}
            {canInstall && <button type="button" className="chip-button" aria-label="Install app" onClick={install}><Icon name="download" size={16} /><span>Install app</span></button>}
            {(user?.admin || user?.captain || user?.player) && <button type="button" className="chip-button" aria-label="Sign out" disabled={loggingOut} onClick={logout}><Icon name="logout" size={16} /><span>{loggingOut ? 'Signing out…' : 'Sign out'}</span></button>}
          </div>
        </div>
      </header>

      {triace && <EarlyBirdBar />}
      <main>
        {!online && <p className="banner offline" role="status"><Icon name="wifiOff" size={16} /> You’re offline. Saved pages still work; reconnect before registering.</p>}
        {savedAt && <p className="banner offline" role="status"><Icon name="wifiOff" size={16} /> Showing data saved {new Date(savedAt).toLocaleString()}. It refreshes as soon as a connection is available.</p>}
        {updated && <p className="banner update" role="status"><Icon name="refresh" size={16} /> A new version is ready. <button type="button" onClick={() => location.reload()}>Reload</button></p>}
        <Message error>{shownError}</Message>
        {error && shownError === FRIENDLY_ERROR && (
          <details className="error-details">
            <summary>Technical details (for the tournament admin)</summary>
            <p><code>{error}</code></p>
            <p><strong>Likely fix:</strong> {diagnose(error)}</p>
            <p><Link to="/status">Run the full setup check →</Link></p>
          </details>
        )}
        <Suspense fallback={<div className="page-loading" aria-busy="true"><span className="spinner" /> Loading…</div>}>
          <Routes>
            <Route path="/" element={<Navigate to="/home" replace />} />
            {/* Player Home and the Ladder share the ladder's data provider; TRIACE pages never load ladder data. */}
            <Route element={<AppLadderHost><LadderProvider><Outlet /></LadderProvider></AppLadderHost>}>
              <Route path="/home" element={<PlayerHome />} />
              <Route path="/ladder" element={<LadderLayout />}>
                <Route index element={<LadderStandings />} />
                <Route path="matches" element={<LadderMatches />} />
                <Route path="activity" element={<LadderActivity />} />
                <Route path="rules" element={<LadderRules />} />
                <Route path="admin" element={<LadderOrganizer />} />
                <Route path="organizer" element={<Navigate to="/ladder/admin" replace />} />
              </Route>
            </Route>
            <Route path="/ladder/2026" element={<AppLadderHost><Ladder2026 /></AppLadderHost>} />
            {MODULES.filter(m => m.status === 'soon').map(m => <Route key={m.id} path={m.path} element={<ComingSoon name={m.name} />} />)}
            <Route path="/triace" element={<TriaceHome />} />
            <Route path="/rules" element={<RulesSeason />} />
            <Route path="/rules/register" element={<Rules />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/scoring" element={<Scoring />} />
            <Route path="/register" element={accepted ? <Register /> : <Navigate to="/rules/register" replace />} />
            <Route path="/tiers" element={<Tiers />} />
            <Route path="/league" element={<League />} />
            <Route path="/team/:teamId" element={<Team />} />
            <Route path="/players" element={<Players />} />
            <Route path="/player/:teamId/:role" element={<Player />} />
            <Route path="/partners" element={<Partners />} />
            <Route path="/status" element={<Status />} />
            <Route path="/captain" element={<CaptainLogin />} />
            <Route path="/player-login" element={<CaptainLogin playerMode />} />
            <Route path="/champions" element={<Champions />} />
            <Route path="/rankings" element={<Rankings />} />
            <Route path="/pprc" element={<Pprc />} />
            <Route path="/pprc/:playerId" element={<PprcPlayer />} />
            <Route path="/history" element={<History />} />
            <Route path="/history/:seasonId" element={<History />} />
            <Route path="/admin/login" element={<Login />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        {triace && <footer className="site-foot"><p>TriAce Tennis · Powered by Prosper Open</p></footer>}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <TournamentProvider>
        <RulesAccessProvider>
          <Layout />
        </RulesAccessProvider>
      </TournamentProvider>
    </BrowserRouter>
  );
}

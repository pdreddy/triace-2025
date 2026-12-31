import { lazy, useState, Suspense } from 'react';
import { useTournament, TournamentProvider } from './hooks/useTournament';
import { useRulesAccess, RulesAccessProvider } from './hooks/useRulesAccess';
import { usePwa } from './hooks/usePwa';
import { useLocation, Link, Routes, Route, Navigate, Outlet, BrowserRouter } from 'react-router-dom';
import { moduleForPath, MODULES } from './features/modules.js';
import { AppHeader } from './shell/AppHeader.jsx';
import { EarlyBirdBar } from './components/EarlyBird';
import { Icon } from './components/Icons';
import { Message } from './components/UI';
import { diagnose } from './services/diagnose.js';
import AppLadderHost from './features/AppLadderHost';
import { LadderProvider } from '@ladder/web/LadderContext.jsx';
import { NotFound } from './shell/NotFound.jsx';

const Account = lazy(() => import('./pages/Account'));
const Koc = lazy(() => import('./pages/Koc'));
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
const SCREENS = { '/home': 'home', '/rules': 'rules', '/': 'home', '/register': 'register', '/tiers': 'tiers', '/league': 'league', '/players': 'players', '/champions': 'champions', '/partners': 'partners', '/admin/login': 'login', '/captain': 'login', '/player-login': 'login', '/admin': 'admin' };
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
<AppHeader triace={triace} module={module} accepted={accepted} path={path} user={user} service={service} connected={connected} online={online} canInstall={canInstall} install={install} loggingOut={loggingOut} logout={logout} />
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
            <Route path="/account" element={<Account />} />
            <Route path="/koc/*" element={<Koc />} />
            <Route path="/rules" element={<Rules />} />
            <Route path="/register" element={accepted ? <Register /> : <Navigate to="/rules" replace />} />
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

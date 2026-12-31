import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ROLES, isBootstrapSuperAdmin } from '../utils/roles';
import { DEFAULT_ADMIN_USERS, normalizeAdminUsername } from '../data/initialTeams';
import { writeAuditLog } from '../services/AuditService';
import { useUserAccount } from '../contexts/UserAccountContext';
import {
  friendlyAuthError,
  getMasterUser,
  sendResetEmail,
  syncCaptainAssignment
} from '../services/UserAccountService';
import { getClaimedRosterForUid } from '../services/ClaimService';
import { getPlayer } from '../services/PlayerService';
import { resolveCaptainTeam } from '../utils/captain';
import { get, ref, update } from 'firebase/database';
import { db } from '../firebase';
import { PATHS, ACCOUNT_PATHS } from '../firebasePaths';
import TeamLogo from '../components/TeamLogo';

const RECOVERY_PINS = {
  [ROLES.SUPER_ADMIN]: '19850905',
  [ROLES.ADMIN]: '00000000',
};

// Routes an admin (or staff) is allowed to be sent to after login.
const STAFF_NEXT = ['/admin', '/admin/claims', '/audit', '/score'];

export default function Login({ teams, adminConfig }) {
  const [view, setView] = useState('signin');      // 'signin' | 'forgot' | 'sent'
  const [mode, setMode] = useState('account');      // 'account' | 'captain'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [legacyTeamId, setLegacyTeamId] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showLegacyPassword, setShowLegacyPassword] = useState(false);

  const { loginAdmin, loginTeam, logout: logoutStaff } = useAuth();
  const { login: loginPlayer, logout: logoutPlayer, isSignedIn: playerSignedIn } = useUserAccount();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedNext = location.state?.next;
  const next = requestedNext && requestedNext !== '/login' ? requestedNext : null;
  const nextPath = next ? String(next).split(/[?#]/)[0] : null;
  const teamList = Object.values(teams || {}).sort((a, b) => (a.gradient || 0) - (b.gradient || 0));
  const selectedLegacyTeam = legacyTeamId ? teams?.[legacyTeamId] : null;

  // Optional club branding accent (subtle, config-driven — falls back gracefully).
  const clubName = adminConfig?.clubName || adminConfig?.branding?.name || '';
  const accent = adminConfig?.brandColor || adminConfig?.branding?.color || '';
  const shellStyle = accent ? { '--lx-accent': accent } : undefined;

  /* ── Admin path: keeps existing username/PIN credentials working on the
        unified form. Returns true when it handled the attempt (success OR a
        surfaced error), false when the identifier is not an admin. ── */
  const tryAdminLogin = async (identifier) => {
    const username = normalizeAdminUsername(identifier);
    const users = adminConfig?.users || {};
    const configuredEntry = Object.entries(users).find(([key, val]) =>
      normalizeAdminUsername(key) === username ||
      (val?.email && String(val.email).toLowerCase() === identifier.toLowerCase()));
    const configuredUser = configuredEntry?.[1] || null;
    const defaultUser = username ? DEFAULT_ADMIN_USERS[username] : null;
    const adminUser = configuredUser || defaultUser;
    if (!adminUser) return false; // not an admin identifier → let Firebase handle it

    const adminRole = adminUser?.role || adminConfig?.role || ROLES.SUPER_ADMIN;
    const rolePassword = adminRole === ROLES.SUPER_ADMIN
      ? String(adminConfig?.superAdminPassword || adminConfig?.password || '').trim()
      : String(adminConfig?.adminPassword || adminConfig?.password || '').trim();
    const allowedPasswords = [configuredUser?.password, ...(configuredUser?.passwords || []), rolePassword]
      .map((value) => String(value || '').trim()).filter(Boolean);
    const recoveryPin = RECOVERY_PINS[adminRole];
    const usedPin = recoveryPin && password.trim() === recoveryPin;

    if (!usedPin && !allowedPasswords[0]) { setError('Admin password not configured yet.'); return true; }
    if (usedPin || allowedPasswords.includes(password.trim())) {
      if (playerSignedIn) await logoutPlayer();
      const idKey = configuredEntry?.[0] ? normalizeAdminUsername(configuredEntry[0]) : username;
      const session = { role: adminRole, userId: idKey || adminRole, name: adminUser?.name || idKey || adminRole, loginAt: Date.now(), loginViaPin: usedPin };
      loginAdmin(adminRole, { username: session.userId, name: session.name, loginViaPin: usedPin });
      await writeAuditLog({ actionType: usedPin ? 'LoginViaPin' : 'Login', session, targetType: 'user', targetId: session.userId }).catch(() => {});
      navigate(next && STAFF_NEXT.includes(nextPath) ? next : '/admin', { replace: true });
      return true;
    }
    setError('Incorrect admin username or password.');
    return true;
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (loading) return; // guard against double-submit (Enter + click)
    setError('');
    const identifier = email.trim();
    if (!identifier || !password.trim()) { setError('Enter your email and password.'); return; }
    setLoading(true);
    try {
      // 1. Admin credentials (username + admin password / recovery PIN).
      if (await tryAdminLogin(identifier)) return;

      // 2. Player account (Firebase email/password). Role is derived after login.
      const user = await loginPlayer({ email: identifier, password });
      logoutStaff(); // drop any stale captain/admin session before routing by role

      // Resolve role/route from the account record. Any failure here is post-login
      // (the user IS signed in), so fall back to a safe destination rather than
      // trapping them on the login screen with an error.
      try {
        const master = await getMasterUser(user.uid);

        // A Firebase account flagged admin/super_admin gets the staff session
        // (so admin routes/UI work) and lands on the admin dashboard. Its auth
        // token also satisfies the super-admin database rules for admin actions.
        const dbRole = String(master?.role || '').toLowerCase();
        const bootstrap = isBootstrapSuperAdmin(user.uid);
        if (dbRole === 'admin' || dbRole === 'super_admin' || bootstrap) {
          const adminRole = (dbRole === 'admin') ? ROLES.ADMIN : ROLES.SUPER_ADMIN;
          // Self-heal: reflect the uid bootstrap in the DB so it reads super_admin
          // (best-effort — succeeds once the updated rules are deployed).
          if (bootstrap && dbRole !== 'super_admin' && master) {
            update(ref(db, `${ACCOUNT_PATHS.masterUsers}/${user.uid}`), { role: 'super_admin', updatedAt: Date.now() }).catch(() => {});
          }
          loginAdmin(adminRole, { username: master?.email || user.uid, name: master?.fullName || master?.displayName || 'Admin' });
          navigate(next && STAFF_NEXT.includes(next) ? next : '/admin', { replace: true });
          return;
        }

        const claimedRoster = !master?.playerId ? await getClaimedRosterForUid(user.uid).catch(() => null) : null;
        const playerId = master?.playerId || claimedRoster?.playerId || null;
        const player = playerId ? await getPlayer(playerId).catch(() => null) : null;
        if (master && claimedRoster?.playerId && !master.playerId) {
          update(ref(db), {
            [`${ACCOUNT_PATHS.masterUsers}/${user.uid}/playerId`]: claimedRoster.playerId,
            [`${ACCOUNT_PATHS.masterUsers}/${user.uid}/profileCompleted`]: true,
            [`${ACCOUNT_PATHS.masterUsers}/${user.uid}/updatedAt`]: Date.now()
          }).catch(() => {});
        }
        const playerForCaptain = player || (claimedRoster ? {
          fullName: claimedRoster.name || master?.fullName || '',
          linkedRoster: {
            name: claimedRoster.name || '',
            teamId: claimedRoster.teamId || '',
            teamName: claimedRoster.teamName || ''
          }
        } : null);
        // Captain detection needs the roster. If team data hasn't hydrated into
        // the app store yet (cold login), fetch it once so a captain isn't missed
        // and routed as a plain player.
        let roster = teams;
        if (!roster || Object.keys(roster).length === 0) {
          roster = await get(ref(db, PATHS.teams)).then((s) => s.val() || {}).catch(() => ({}));
        }
        const captainTeam = resolveCaptainTeam({ masterUser: master, player: playerForCaptain, teams: roster });

        if (captainTeam) {
          // Captain → auto-establish their team session and land on the captain
          // dashboard; a one-time prompt (see AppHeader) offers the player view.
          await syncCaptainAssignment(user.uid, captainTeam, master);
          loginTeam(captainTeam.id, captainTeam.name);
          try { sessionStorage.setItem('koc_view_choice_pending', '1'); } catch {}
          navigate('/', { replace: true });
        } else {
          // Player → their own profile (onboarding gate handles accounts with no player yet).
          const dest = '/more';
          const chosen = next && !STAFF_NEXT.includes(nextPath) ? next : dest;
          navigate(chosen, { replace: true });
        }
      } catch {
        navigate('/more', { replace: true });
      }
    } catch (err) {
      setError(friendlyAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };


  const handleLegacyCaptainLogin = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    if (!legacyTeamId) { setError('Please choose your team.'); return; }
    const team = teams?.[legacyTeamId];
    if (!team) { setError('Team not found. Refresh and try again.'); return; }
    if (!legacyPassword.trim()) { setError('Enter your team password.'); return; }
    setLoading(true);
    try {
      if (legacyPassword.trim() !== String(team.password || '')) {
        setError('Incorrect team password.');
        return;
      }
      if (playerSignedIn) await logoutPlayer();
      const nextSession = { role: ROLES.CAPTAIN, teamId: team.id, teamName: team.name, loginAt: Date.now(), loginViaLegacyPassword: true };
      loginTeam(team.id, team.name);
      await writeAuditLog({ actionType: 'Login', session: nextSession, targetType: 'team', targetId: team.id }).catch(() => {});
      navigate(next && !STAFF_NEXT.includes(nextPath) ? next : '/', { replace: true });
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    if (loading) return; // guard against double-submit
    setError('');
    const addr = (forgotEmail.trim() || email.trim());
    if (!addr) { setError('Enter your email address.'); return; }
    setLoading(true);
    try {
      await sendResetEmail(addr);
      setSentTo(addr);
      setView('sent');
    } catch (err) {
      // Don't reveal whether an account exists — treat "not found" as sent too.
      if (err?.code === 'auth/user-not-found') { setSentTo(addr); setView('sent'); }
      else if (err?.code === 'app/rate-limited') setError(`Too many reset requests. Try again in ${Math.ceil((err.waitMs || 0) / 1000)}s.`);
      else setError(friendlyAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };

  const backToSignIn = () => { setView('signin'); setError(''); };

  return (
    <div className="lx-shell" style={shellStyle}>
      {/* LEFT — branding panel */}
      <div className="lx-brand" aria-hidden="true">
        <div className="lx-brand-inner">
          <div className="lx-logos">
            <img src="/koc/logos/koc-logo.svg" alt="" className="lx-logo" />
            <span className="lx-x">×</span>
            <img src="/koc/logos/pprc-logo.svg" alt="" className="lx-logo" />
          </div>
          <h2 className="lx-brand-title">{clubName || 'KOC Tennis League'}</h2>
          <p className="lx-brand-sub">Prosper Premier Racquet Club · Season 2024</p>
          <div className="lx-stats">
            <div className="lx-stat"><strong>16</strong><span>Teams</span></div>
            <div className="lx-stat"><strong>2</strong><span>Groups</span></div>
            <div className="lx-stat"><strong>Top 4</strong><span>Qualify</span></div>
          </div>
        </div>
        <div className="lx-brand-bg" />
      </div>

      {/* RIGHT — form panel */}
      <div className="lx-form-panel">
        <div className="lx-form-wrap" data-testid="login-card">

          <div className="lx-form-header">
            <div className="lx-form-logo-pair" aria-label="KOC and PPRC">
              <img src="/koc/logos/koc-logo.svg" alt="KOC" />
              <span>×</span>
              <img src="/koc/logos/pprc-logo.svg" alt="PPRC" />
            </div>
            <div>
              <div className="lx-form-title">
                {view === 'signin' ? 'Sign in' : view === 'forgot' ? 'Reset password' : 'Check your email'}
              </div>
              <div className="lx-form-sub">{clubName ? `${clubName} portal` : 'KOC Tennis League portal'}</div>
            </div>
          </div>

          {view === 'signin' && (
            <p className="lx-value-prop">Submit lineups, log scores, and track standings — all in one place.</p>
          )}

          {view === 'signin' && (
            <div className="lx-role-tabs login-mode-tabs" role="tablist" aria-label="Login type">
              <button
                type="button"
                className={`lx-role-tab${mode === 'account' ? ' active' : ''}`}
                onClick={() => { setMode('account'); setError(''); }}
                data-testid="login-tab-account"
              >
                <span className="lx-tab-icon">👤</span>
                <span className="lx-tab-label">Player / Admin</span>
              </button>
              <button
                type="button"
                className={`lx-role-tab${mode === 'captain' ? ' active' : ''}`}
                onClick={() => { setMode('captain'); setError(''); }}
                data-testid="login-tab-team"
              >
                <span className="lx-tab-icon">🎾</span>
                <span className="lx-tab-label">Legacy Captain</span>
              </button>
            </div>
          )}

          {error && (
            <div className="lx-error" data-testid="login-error" role="alert">
              <span>⚠️</span> {error}
            </div>
          )}

          {/* ── Sign in ── */}
          {view === 'signin' && mode === 'account' && (
            <form onSubmit={handleSignIn} className="lx-form">
              <div className="lx-field">
                <label className="lx-label">User ID or Email</label>
                <input
                  className="lx-input"
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com or admin user ID"
                  data-testid="login-email-input"
                  autoComplete="username"
                  autoFocus
                />
              </div>

              <div className="lx-field">
                <div className="lx-label-row">
                  <label className="lx-label">Password</label>
                  <button
                    type="button"
                    className="lx-forgot-link"
                    onClick={() => { setForgotEmail(email.trim()); setError(''); setView('forgot'); }}
                    data-testid="login-forgot-btn"
                  >Forgot Password?</button>
                </div>
                <div className="lx-password-row">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="lx-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    data-testid="login-password-input"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="lx-password-toggle"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    data-testid="login-password-toggle"
                  >
                    {showPassword ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              <button type="submit" className="lx-submit" data-testid="login-submit-btn" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign In →'}
              </button>
            </form>
          )}


          {view === 'signin' && mode === 'captain' && (
            <form onSubmit={handleLegacyCaptainLogin} className="lx-form" data-testid="login-legacy-captain-form">
              <p className="lx-hint">
                Captains can still use the shared team password — no player registration required.
              </p>
              <div className="lx-field">
                <label className="lx-label">Your Team</label>
                <select
                  className="lx-input"
                  value={legacyTeamId}
                  onChange={(e) => setLegacyTeamId(e.target.value)}
                  data-testid="login-team-select"
                >
                  <option value="">— Select your team —</option>
                  {teamList.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.abbreviation})</option>
                  ))}
                </select>
                {selectedLegacyTeam && (
                  <div className="login-team-preview" data-testid="login-team-preview">
                    <TeamLogo team={selectedLegacyTeam} size={46} />
                    <div>
                      <strong>{selectedLegacyTeam.name}</strong>
                      <span>{selectedLegacyTeam.abbreviation} · Group {selectedLegacyTeam.group || 'A'}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="lx-field">
                <label className="lx-label">Team Password</label>
                <div className="lx-password-row">
                  <input
                    type={showLegacyPassword ? 'text' : 'password'}
                    className="lx-input"
                    value={legacyPassword}
                    onChange={(e) => setLegacyPassword(e.target.value)}
                    placeholder="Enter team password"
                    data-testid="login-password-input"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="lx-password-toggle"
                    onClick={() => setShowLegacyPassword((s) => !s)}
                    aria-label={showLegacyPassword ? 'Hide password' : 'Show password'}
                    data-testid="login-legacy-password-toggle"
                  >
                    {showLegacyPassword ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              <button type="submit" className="lx-submit" data-testid="login-submit-btn" disabled={loading}>
                {loading ? 'Signing in…' : 'Captain Sign In →'}
              </button>
            </form>
          )}

          {/* ── Forgot password (email entry) ── */}
          {view === 'forgot' && (
            <form onSubmit={handleForgot} className="lx-form">
              <p className="lx-hint" data-testid="login-forgot-hint">
                Enter your account email and we’ll send you a link to set a new password.
              </p>
              <div className="lx-field">
                <label className="lx-label">Email</label>
                <input
                  className="lx-input"
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@example.com"
                  data-testid="login-forgot-email-input"
                  autoComplete="email"
                  autoFocus
                />
              </div>
              <button type="submit" className="lx-submit" data-testid="login-forgot-submit-btn" disabled={loading}>
                {loading ? 'Sending…' : 'Send reset link'}
              </button>
              <button type="button" className="lx-textlink" onClick={backToSignIn} data-testid="login-forgot-back-btn">
                ‹ Back to sign in
              </button>
            </form>
          )}

          {/* ── Reset link sent ── */}
          {view === 'sent' && (
            <div className="lx-form" data-testid="login-reset-sent">
              <p className="lx-hint">
                If an account exists for <strong>{sentTo}</strong>, a password reset link is on its way.
                Open it to set a new password, then sign in.
              </p>
              <button type="button" className="lx-submit" onClick={backToSignIn} data-testid="login-reset-sent-back">
                Back to sign in
              </button>
            </div>
          )}

          {view === 'signin' && mode === 'account' && (
            <div className="lx-guest">
              <span>New to KOC?</span>
              <button
                type="button"
                className="lx-guest-btn"
                onClick={() => navigate('/signup?switch=1')}
                data-testid="login-signup-btn"
              >Register or claim your profile</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

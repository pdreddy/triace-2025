import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useUserAccount } from '../contexts/UserAccountContext';
import { ROLES, hasRole, canViewAudit } from '../utils/roles';
import { writeAuditLog } from '../services/AuditService';
import { subscribeNotifications, unreadCount } from '../services/NotificationService';
import useAppStore, { selectMatches, selectSchedule, selectTeams } from '../store/appStore';
import { computeRecord, normalize } from '../services/ClaimService';
import { getPlayer } from '../services/PlayerService';
import { subscribePredictions } from '../services/PredictionService';
import { changeOwnPassword, friendlyAuthError, updateOwnAccountProfile } from '../services/UserAccountService';
import { computePTRX, buildRatingByName } from '../utils/ptrx';


function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
}

const publicShortcuts = [
  { to: '/schedule', icon: '📅', label: 'Schedule', desc: 'Upcoming and completed fixtures', testid: 'more-schedule' },
  { to: '/summary', icon: '📣', label: 'Tournament Summary', desc: 'Pending and completed matches, schedule-wise — ready to share on WhatsApp', testid: 'more-summary' },
  { to: '/standings', icon: '📊', label: 'Standings', desc: 'Group tables and points', testid: 'more-standings' },
  { to: '/playoffs', icon: '🏆', label: 'Playoffs', desc: 'Quarterfinal, semifinal, and final bracket', testid: 'more-playoffs' },
  { to: '/rankings', icon: '🏅', label: 'PTRX Ratings', desc: 'PTRX player index leaderboard', testid: 'more-rankings' },
  { to: '/players', icon: '🏆', label: 'League Players', desc: 'Browse player PTRX, form, analytics, and recent match history', testid: 'more-player-profiles' },
  { to: '/history', icon: '📜', label: 'Match History', desc: 'View past results', testid: 'more-history' },
  { to: '/matchups', icon: '🎾', label: 'Matchups', desc: 'Head-to-head team matchups and score lines', testid: 'more-matchups' },
  { to: '/betting', icon: '🪙', label: 'Betting Dashboard', desc: 'Who bet on each match, and the top coin winners', testid: 'more-betting' },
  { to: '/tournaments', icon: '🏆', label: 'Tournaments', desc: 'Knockout events for KOC members', testid: 'more-tournaments' },
  { to: '/sponsors', icon: '🤝', label: 'Sponsors', desc: 'The partners powering KOC', testid: 'more-sponsors' },
  { to: '/rules', icon: '📋', label: 'Rules', desc: 'KOC rules, scoring, and lineup guidance', testid: 'more-rules' }
];

export function buildMoreSections(session) {
  const sections = [{ title: 'Public shortcuts', items: [...publicShortcuts] }];

  if (hasRole(session, [ROLES.GUEST])) {
    sections.push({
      title: 'Account',
      items: [
        { to: '/signup', icon: '✨', label: 'Create your account', desc: 'Join KOC — coins, rankings, and your Player Home', testid: 'more-signup' },
        { to: '/login', icon: '🔒', label: 'Captain / Admin Login', desc: 'Sign in to enter scores', testid: 'more-login' }
      ]
    });
    return sections;
  }

  if (hasRole(session, [ROLES.CAPTAIN])) {
    sections.unshift({
      title: 'Captain shortcuts',
      items: [
        { to: '/', icon: '🎾', label: 'My Lineup', desc: 'Open your dashboard lineup submissions', testid: 'more-my-lineup' },
        { to: '/score', icon: '✍️', label: 'Enter Score', desc: `Logged in as ${session.teamName || 'captain'}`, testid: 'more-score' },
        { disabled: true, icon: '🔔', label: 'Notifications', desc: 'Push alerts are coming soon', testid: 'more-notifications' }
      ]
    });
  }

  if (hasRole(session, [ROLES.ADMIN, ROLES.SUPER_ADMIN])) {
    const adminItems = [
      { to: '/admin', icon: '⚙️', label: 'Admin Dashboard', desc: 'Manage teams, schedules, and operations', testid: 'more-admin' },
      { to: '/teams', icon: '👥', label: 'Team Management', desc: 'Review teams, captains, and rosters', testid: 'more-teams' },
      { to: '/admin/claims', icon: '🪪', label: 'Player Claims', desc: 'Review claim requests and manage player records', testid: 'more-claims' },
      { to: '/score', icon: '✍️', label: 'Enter Score', desc: 'Admin score entry', testid: 'more-score' },
      { to: '/summary', icon: '📣', label: 'Tournament Summary', desc: 'Pending and completed matches — ready to share on WhatsApp', testid: 'more-admin-summary' },
      { disabled: true, icon: '🔔', label: 'Notifications', desc: 'Push alerts are coming soon', testid: 'more-notifications' }
    ];
    if (canViewAudit(session)) adminItems.push({ to: '/audit', icon: '🧾', label: 'Audit Logs', desc: 'SUPER_ADMIN-only system activity', testid: 'more-audit' });
    sections.unshift({ title: 'Admin shortcuts', items: adminItems });
  }

  return sections;
}

function lineIncludesPlayer(line, playerName) {
  const nm = normalize(playerName);
  if (!nm) return false;
  const team1 = (line?.players?.team1 || []).map(normalize);
  const team2 = (line?.players?.team2 || []).map(normalize);
  return team1.includes(nm) || team2.includes(nm);
}

function matchIncludesPlayer(match, playerName) {
  return (match?.lines || []).some(line => lineIncludesPlayer(line, playerName));
}

function PlayerHomeDashboard({ account, masterUser }) {
  const { loginTeam } = useAuth();
  const teams = useAppStore(selectTeams);
  const matches = useAppStore(selectMatches);
  const schedule = useAppStore(selectSchedule);
  const [player, setPlayer] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileForm, setProfileForm] = useState({ fullName: '', displayName: '', phone: '', photoURL: '', nickname: '', homeClub: '', city: '', bio: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [accountMsg, setAccountMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!masterUser?.playerId) { setPlayer(null); return undefined; }
    getPlayer(masterUser.playerId).then((record) => { if (!cancelled) setPlayer(record); }).catch(() => { if (!cancelled) setPlayer(null); });
    return () => { cancelled = true; };
  }, [masterUser?.playerId]);

  useEffect(() => {
    if (!account?.uid) { setPredictions([]); return undefined; }
    return subscribePredictions(account.uid, setPredictions);
  }, [account?.uid]);

  useEffect(() => {
    setProfileForm({
      fullName: player?.fullName || masterUser?.fullName || account?.displayName || '',
      displayName: player?.displayName || masterUser?.displayName || '',
      phone: masterUser?.phone || '',
      photoURL: player?.photoURL || masterUser?.photoURL || '',
      nickname: player?.nickname || '',
      homeClub: player?.homeClub || '',
      city: player?.city || '',
      bio: player?.bio || ''
    });
  }, [account?.displayName, masterUser, player]);

  const flashAccount = (msg) => { setAccountMsg(msg); setTimeout(() => setAccountMsg(''), 3200); };
  const setProfileField = (key) => (event) => setProfileForm((form) => ({ ...form, [key]: event.target.value }));
  const setPasswordField = (key) => (event) => setPasswordForm((form) => ({ ...form, [key]: event.target.value }));
  const saveProfile = async (event) => {
    event.preventDefault();
    if (!account?.uid) return;
    setSavingProfile(true);
    try {
      await updateOwnAccountProfile(account.uid, { ...profileForm, playerId: masterUser?.playerId });
      setPlayer((prev) => prev ? { ...prev, ...profileForm, updatedAt: Date.now() } : prev);
      setProfileOpen(false);
      flashAccount('Account updated.');
    } catch (error) {
      flashAccount(error?.message || 'Could not update account.');
    } finally {
      setSavingProfile(false);
    }
  };
  const savePassword = async (event) => {
    event.preventDefault();
    setSavingPassword(true);
    try {
      await changeOwnPassword(passwordForm);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordOpen(false);
      flashAccount('Password changed.');
    } catch (error) {
      flashAccount(friendlyAuthError(error?.code) || error?.message || 'Could not change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const playerName = player?.linkedRoster?.name || player?.fullName || masterUser?.fullName || account?.displayName || '';
  const teamId = player?.linkedRoster?.teamId || player?.teamId || null;
  const teamName = player?.linkedRoster?.teamName || (teamId ? teams?.[teamId]?.name : '') || 'KOC';
  const record = useMemo(() => computeRecord(playerName, matches), [playerName, matches]);
  const winPct = record.matches ? Math.round((record.wins / record.matches) * 100) : 0;
  const playerMatches = useMemo(() => (matches || []).filter(match => matchIncludesPlayer(match, playerName)), [matches, playerName]);
  const upcoming = useMemo(() => Object.values(schedule || {})
    .filter(item => item?.type !== 'buffer')
    .filter(item => !teamId || item.team1Id === teamId || item.team2Id === teamId)
    .filter(item => item.status !== 'completed')
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || '')))
    .slice(0, 3), [schedule, teamId]);
  const openPredictions = predictions.filter(p => p.status === 'open').length;
  const wonPredictions = predictions.filter(p => p.status === 'won').length;
  const recent = playerMatches.slice(0, 3);

  const ratingByName = useMemo(() => buildRatingByName(teams), [teams]);
  // Prefer the roster UTR (the same seed League Players uses) so PTRX matches
  // across views; fall back to the claimed/master rating when off-roster.
  const seedRating = ratingByName[String(playerName || '').toLowerCase().trim()]
    ?? player?.rating ?? masterUser?.rating ?? null;
  const ptrx = useMemo(
    () => computePTRX({ name: playerName, seedRating, wins: record.wins, losses: record.losses, matches, ratingByName }),
    [playerName, seedRating, record.wins, record.losses, matches, ratingByName]
  );
  const ptrxDelta = ptrx != null && Number.isFinite(parseFloat(seedRating)) ? ptrx - parseFloat(seedRating) : 0;

  return (
    <section className="player-home profile-home" data-testid="player-home-dashboard">
      <div className="profile-home-card">
        <div className="profile-home-top">
          <div className="profile-home-avatar" style={player?.photoURL ? { backgroundImage: `url(${player.photoURL})` } : undefined}>
            {!player?.photoURL && <span>{initials(playerName)}</span>}
          </div>
          <div className="profile-home-identity">
            <div className="profile-home-name-row">
              <h1>{playerName || 'Your player home'}</h1>
              {(player?.verified || masterUser?.playerId) && <span className="profile-home-verified" title="Verified profile">✓</span>}
            </div>
            <span className="profile-home-team">{teamName}</span>
            <p>Your match hub for performance, schedule, coins, predictions, and rewards.</p>
          </div>
          <div className="profile-home-focus" aria-label="Player home focus">
            <strong>{masterUser?.level ?? 1}</strong>
            <span>Level</span>
          </div>
        </div>

        <div className="profile-home-stats" data-testid="player-home-stats">
          <div className="profile-home-stat primary"><strong>{ptrx != null ? ptrx.toFixed(2) : 'NR'}</strong><span>PTRX</span><small>{ptrx != null ? `${ptrxDelta >= 0 ? '+' : ''}${ptrxDelta.toFixed(2)} vs UTR` : 'PPRC index'}</small></div>
          <div className="profile-home-stat"><strong>{record.wins}-{record.losses}</strong><span>Record</span><small>{record.matches} matches</small></div>
          <div className="profile-home-stat"><strong>{winPct}%</strong><span>Win %</span></div>
          <div className="profile-home-stat"><strong>{masterUser?.coins ?? 0}</strong><span>Coins</span><small>Only you</small></div>
        </div>

        <div className="profile-home-winbar" aria-label={`${winPct}% win rate`}><span style={{ width: `${Math.min(100, winPct)}%` }} /></div>

        {!masterUser?.playerId && <Link className="profile-home-setup" to="/onboarding" data-testid="player-home-profile-link"><span>✨</span><span><strong>Finish player setup</strong><small>Claim your roster profile to unlock ratings and match history.</small></span><b>›</b></Link>}

        <nav className="profile-home-actions" aria-label="Player shortcuts">
          <Link className="btn small" to="/schedule"><span aria-hidden="true">📅</span><span>Schedule</span></Link>
          <Link className="btn small ghost" to="/play"><span aria-hidden="true">🎁</span><span>Rewards</span></Link>
          <Link className="btn small ghost" to="/friends"><span aria-hidden="true">👥</span><span>Friends</span></Link>
          <Link className="btn small ghost" to="/fantasy"><span aria-hidden="true">🏆</span><span>Fantasy</span></Link>
          {masterUser?.captainTeamId && <button type="button" className="btn small ghost" onClick={() => loginTeam(masterUser.captainTeamId, masterUser.captainTeamName || 'Captain Team')}><span aria-hidden="true">🎾</span><span>Captain</span></button>}
        </nav>
        <div className="profile-home-account-actions" aria-label="Account actions">
          <button type="button" className="btn small" onClick={() => { setProfileOpen((v) => !v); setPasswordOpen(false); }} data-testid="player-home-edit-profile">Edit account</button>
          <button type="button" className="btn small ghost" onClick={() => { setPasswordOpen((v) => !v); setProfileOpen(false); }} data-testid="player-home-change-password">Change password</button>
        </div>

        {(profileOpen || passwordOpen) && (
          <div className="profile-home-editor" data-testid="player-home-editor">
            {profileOpen && (
              <form onSubmit={saveProfile} className="profile-home-form" data-testid="player-home-profile-form">
                <div className="player-panel-head"><h3>Edit account</h3><button type="button" className="link-button" onClick={() => setProfileOpen(false)}>Close</button></div>
                <label>Full name<input className="input" value={profileForm.fullName} onChange={setProfileField('fullName')} /></label>
                <label>Display name<input className="input" value={profileForm.displayName} onChange={setProfileField('displayName')} /></label>
                <label>Phone<input className="input" value={profileForm.phone} onChange={setProfileField('phone')} /></label>
                <label>Photo URL<input className="input" value={profileForm.photoURL} onChange={setProfileField('photoURL')} /></label>
                <label>Nickname<input className="input" value={profileForm.nickname} onChange={setProfileField('nickname')} /></label>
                <label>Home club<input className="input" value={profileForm.homeClub} onChange={setProfileField('homeClub')} /></label>
                <label>City<input className="input" value={profileForm.city} onChange={setProfileField('city')} /></label>
                <label className="wide">Bio<textarea className="input" rows="3" value={profileForm.bio} onChange={setProfileField('bio')} /></label>
                <div className="profile-home-form-actions"><button className="btn small" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save account'}</button></div>
              </form>
            )}
            {passwordOpen && (
              <form onSubmit={savePassword} className="profile-home-form password" data-testid="player-home-password-form">
                <div className="player-panel-head"><h3>Change password</h3><button type="button" className="link-button" onClick={() => setPasswordOpen(false)}>Close</button></div>
                <label>Current password<input className="input" type="password" value={passwordForm.currentPassword} onChange={setPasswordField('currentPassword')} autoComplete="current-password" /></label>
                <label>New password<input className="input" type="password" value={passwordForm.newPassword} onChange={setPasswordField('newPassword')} autoComplete="new-password" /></label>
                <label>Confirm new password<input className="input" type="password" value={passwordForm.confirmPassword} onChange={setPasswordField('confirmPassword')} autoComplete="new-password" /></label>
                <div className="profile-home-form-actions"><button className="btn small" disabled={savingPassword}>{savingPassword ? 'Updating…' : 'Update password'}</button></div>
              </form>
            )}
          </div>
        )}
        {accountMsg && <div className="acx-toast" role="status">{accountMsg}</div>}

        <div className="profile-home-panels">
          <section className="profile-home-panel" data-testid="player-week-activity">
            <div className="player-panel-head"><h3>This week</h3><Link to="/schedule">View schedule</Link></div>
            {upcoming.length ? upcoming.map(item => {
              const opponentId = item.team1Id === teamId ? item.team2Id : item.team1Id;
              const opponent = teams?.[opponentId]?.name || item.team2Name || item.team1Name || 'Opponent';
              return <div className="player-activity-row" key={item.id || `${item.date}-${opponent}`}><span>🎾</span><div><strong>{opponent}</strong><small>{item.round || 'Match'} · {item.date || 'TBD'} {item.time || ''}</small></div></div>;
            }) : <p className="player-empty">No team fixtures found for this week yet.</p>}
          </section>

          <section className="profile-home-panel" data-testid="player-performance-card">
            <div className="player-panel-head"><h3>Player status</h3>{!masterUser?.playerId && <Link to="/onboarding">Setup</Link>}</div>
            <p className="player-panel-copy">{record.matches ? `You have won ${record.wins} of ${record.matches} recorded lines this season.` : 'Finish player setup to unlock match performance.'}</p>
            <p className="player-panel-copy"><strong>{wonPredictions} prediction wins</strong> · {openPredictions} open bets · Level {masterUser?.level ?? 1}</p>
          </section>

          <section className="profile-home-panel" data-testid="player-achievements">
            <div className="player-panel-head"><h3>Achievements</h3><Link to="/play">Rewards</Link></div>
            {Object.keys(player?.achievements || {}).length
              ? <div className="profile-home-chips">{Object.keys(player.achievements).map((a) => <span key={a}>{a}</span>)}</div>
              : <p className="player-empty">No achievements yet — keep playing to unlock badges and rewards.</p>}
          </section>

          <section className="profile-home-panel" data-testid="player-team-history">
            <div className="player-panel-head"><h3>Team history</h3><Link to="/teams">Teams</Link></div>
            <p className="player-panel-copy">Current: <strong>{teamName}</strong></p>
            <p className="player-panel-copy">Player Home, account settings, rewards, and team identity now live here in one place.</p>
          </section>

          <section className="profile-home-panel" data-testid="player-recent-results">
            <div className="player-panel-head"><h3>Recent results</h3><Link to="/history">History</Link></div>
            {recent.length ? recent.map(match => <div className="player-activity-row" key={match.id}><span>✅</span><div><strong>{match.t1Name || 'Team 1'} vs {match.t2Name || 'Team 2'}</strong><small>{match.date || (match.ts ? new Date(match.ts).toLocaleDateString() : 'Recent match')}</small></div></div>) : <p className="player-empty">No recorded results yet.</p>}
          </section>
        </div>

        <p className="profile-home-foot">Joined {player?.joinDate ? new Date(player.joinDate).toLocaleDateString() : '—'}{masterUser?.playerId ? ` · Player ID ${masterUser.playerId}` : ''}</p>
      </div>
    </section>
  );
}

function ShortcutCard({ item }) {
  const content = (
    <>
      <div className="more-shortcut-icon">{item.icon}</div>
      <div className="more-shortcut-copy">
        <div className="more-shortcut-title">{item.label}</div>
        <div className="muted more-shortcut-desc">{item.desc}</div>
      </div>
      <span className="more-shortcut-chevron">{item.disabled ? 'Soon' : '›'}</span>
    </>
  );
  if (item.disabled) {
    return <div className="card more-shortcut disabled" data-testid={item.testid} aria-disabled="true">{content}</div>;
  }
  return <Link key={item.to} to={item.to} className="card more-shortcut" data-testid={item.testid}>{content}</Link>;
}

function AccountBanner({ account, masterUser }) {
  const navigate = useNavigate();
  const { logout } = useUserAccount();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!account?.uid) return undefined;
    return subscribeNotifications(account.uid, (list) => setUnread(unreadCount(list)));
  }, [account]);
  const name = masterUser?.fullName || account?.displayName || account?.email || 'Your account';
  const handleAccountLogout = async () => { await logout(); navigate('/', { replace: true }); };
  return (
    <section className="more-account" data-testid="more-account">
      <div className="more-account-id">
        <span className="more-account-avatar">{String(name).trim().charAt(0).toUpperCase() || 'U'}</span>
        <div className="more-account-copy">
          <span className="more-account-name">{name}</span>
          <span className="more-account-email">{account?.email}</span>
        </div>
      </div>
      <div className="more-account-stats" aria-hidden="true">
        <span className="more-account-stat"><b>{masterUser?.coins ?? 0}</b>coins</span>
        <span className="more-account-stat"><b>{masterUser?.level ?? 1}</b>level</span>
        <span className="more-account-stat"><b>{masterUser?.xp ?? 0}</b>xp</span>
      </div>
      <div className="more-account-actions">
        {masterUser?.playerId
          ? <Link className="btn small" to="/more" data-testid="more-my-profile">Player Home</Link>
          : <Link className="btn small" to="/onboarding" data-testid="more-finish-onboarding">Finish setup</Link>}
        <Link className="btn small" to="/play" data-testid="more-play">Play &amp; rewards</Link>
        <Link className="btn small ghost" to="/friends" data-testid="more-friends">Friends</Link>
        <Link className="btn small ghost" to="/messages" data-testid="more-messages">Messages</Link>
        <Link className="btn small ghost" to="/fantasy" data-testid="more-fantasy">Fantasy</Link>
        <Link className="btn small ghost more-notif-link" to="/notifications" data-testid="more-notifications-link">
          Notifications{unread > 0 && <span className="more-notif-badge">{unread > 9 ? '9+' : unread}</span>}
        </Link>
        <button className="btn small ghost" onClick={handleAccountLogout} data-testid="more-account-logout">Log out</button>
      </div>
    </section>
  );
}

export default function More() {
  const { session, logout } = useAuth();
  const { account, masterUser, isSignedIn } = useUserAccount();
  const navigate = useNavigate();
  const rawSections = buildMoreSections(session);
  // A signed-in end user already has an account, so drop the "create account" prompt.
  const sections = isSignedIn
    ? rawSections
        .map(s => ({ ...s, items: s.items.filter(i => !['more-signup', 'more-login'].includes(i.testid)) }))
        .filter(s => s.items.length)
    : rawSections;
  const shortcutCount = sections.reduce((total, section) => total + section.items.length, 0);
  const roleLabel = isSignedIn ? 'Member' : (session?.role || 'Guest').toString().replace(/_/g, ' ');
  const isPlayerHome = isSignedIn && hasRole(session, [ROLES.GUEST]);
  const handleLogout = async () => {
    const currentSession = session;
    logout();
    await writeAuditLog({ actionType: 'Logout', session: currentSession, targetType: currentSession?.teamId ? 'team' : 'user', targetId: currentSession?.teamId || currentSession?.userId || currentSession?.role }).catch(() => {});
    navigate('/', { replace: true });
  };

  return (
    <main className="container more-page-shell" data-testid="more-page">
      {!isPlayerHome && (
        <header className="page-title more-hero">
          <div className="more-hero-copy">
            <span className="more-hero-kicker">Command center</span>
            <h1>More</h1>
            <p>Role-aware shortcuts and overflow actions in one place</p>
          </div>
          <div className="more-hero-meta" aria-hidden="true">
            <span className="more-hero-chip">{roleLabel}</span>
            <span className="more-hero-chip subtle">{shortcutCount} shortcuts</span>
          </div>
        </header>
      )}

      {isPlayerHome && <PlayerHomeDashboard account={account} masterUser={masterUser} />}

      {isSignedIn && !isPlayerHome && <AccountBanner account={account} masterUser={masterUser} />}

      <div className="more-sections" data-testid="more-list">
        {sections.map(section => (
          <section className="more-section" key={section.title}>
            <div className="more-section-head">
              <h2>{section.title}</h2>
              <span className="more-section-count">{section.items.length}</span>
            </div>
            <div className="more-shortcut-grid">
              {section.items.map(item => <ShortcutCard key={`${section.title}-${item.testid}`} item={item} />)}
            </div>
          </section>
        ))}

        {!hasRole(session, [ROLES.GUEST]) && (
          <button
            className="btn ghost full"
            onClick={handleLogout}
            data-testid="more-logout-btn"
          >
            Log out
          </button>
        )}
      </div>
    </main>
  );
}

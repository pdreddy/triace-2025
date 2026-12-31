import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTournament, useMyTeams } from '../hooks/useTournament';
import { Field, Message } from '../components/UI';
import { Icon } from '../components/Icons';
import AuthCard from '../components/AuthCard';
import { signInAny } from '../services/signIn';
import { rolesOf } from '@pprc/core/roles.js';

const ROLE_NAMES = { admin: 'Admin', captain: 'Captain', player: 'Player' };
const roleName = role => ROLE_NAMES[role] || `Organiser · ${role.slice(10)}`;

// The one sign-in for admins, captains and players. Signed in, the same page shows who you are and where you can go.
export default function SignIn() {
  const { service, user } = useTournament(), navigate = useNavigate(), teams = useMyTeams();
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await signInAny(service, username, password); setPassword(''); navigate('/home'); }
    catch (e) { setError(`Sign-in failed. ${e.message || 'Check your username and password.'}`); setBusy(false); }
  }
  if (user && !user.anonymous) {
    const roles = rolesOf(user), [teamId] = Object.keys(teams);
    return (
      <AuthCard eyebrow="Your account" title="You’re signed in" intro={<>Signed in as <strong className="mono">{String(user.email || '').split('@')[0]}</strong>{roles.length ? <> · {roles.map(roleName).join(', ')}</> : null}.</>}>
        <div className="auth-actions">
          {roles.includes('admin') && <Link className="button" to="/admin">Open Admin <Icon name="arrow" size={18} /></Link>}
          {roles.includes('captain') && <Link className="button" to="/league">Open the League <Icon name="arrow" size={18} /></Link>}
          {roles.includes('captain') && teamId && <Link className="secondary" to={`/team/${teamId}`}>My team</Link>}
          {roles.includes('player') && <Link className="button" to="/ladder">Open the ladder <Icon name="arrow" size={18} /></Link>}
          {roles.includes('player') && <Link className="secondary" to="/ladder/matches">My matches</Link>}
          {!roles.length && <Link className="button" to="/home">Player Home <Icon name="arrow" size={18} /></Link>}
          <button type="button" className="secondary" onClick={() => service.logout().catch(e => setError(e.message))}>Sign out</button>
        </div>
        <Message error>{error}</Message>
      </AuthCard>
    );
  }
  return (
    <AuthCard eyebrow="PPRC" title="Sign in" intro="One sign-in for players, captains and admins." footer={<>Trouble signing in? <Link to="/status">Setup check</Link></>}>
      <form className="auth-form" onSubmit={submit} aria-label="Sign in">
        <Field id="username" name="username" label="Username or email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" value={username} onChange={e => setUsername(e.target.value)} required />
        <Field id="password" name="password" label="Password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
        <Message error>{error}</Message>
        <button className="button block" disabled={busy || service.loading || !!service.setupError || !username.trim() || !password.trim()}>{busy ? 'Signing in…' : 'Sign in ↗'}</button>
      </form>
    </AuthCard>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTournament } from '../hooks/useTournament';
import { Field, Message } from '../components/UI';

export default function Account() {
  const { user, service } = useTournament();
  const [currentPassword, setCurrentPassword] = useState(''),
    [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(''),
    [saved, setSaved] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError('');
    setSaved(false);
    if (password !== confirm) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await service.changePassword(currentPassword, password);
      setCurrentPassword('');
      setPassword('');
      setConfirm('');
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!user)
    return (
      <section className="page">
        <p role="status">Checking your account…</p>
      </section>
    );
  if (user.anonymous)
    return (
      <section className="page">
        <h1>My account</h1>
        <p>Sign in to manage your account.</p>
        <Link className="button" to="/player-login">
          Player sign in
        </Link>{' '}
        <Link className="secondary" to="/admin/login">
          Organizer sign in
        </Link>
      </section>
    );
  return (
    <section className="page">
      <header className="page-head">
        <p className="eyebrow">PPRC account</p>
        <h1>My account</h1>
        <p>{user.admin ? 'Organizer' : user.captain ? 'Captain' : 'Player'}</p>
      </header>
      {user.playerId && (
        <p>
          <Link className="secondary" to={`/pprc/${encodeURIComponent(user.playerId)}`}>
            Open my PPRC profile
          </Link>
        </p>
      )}
      <form className="card" onSubmit={submit} aria-label="Change password">
        <h2>Change password</h2>
        <p>Use at least 12 characters. Changing your password signs out your other sessions.</p>
        <Field
          id="current-password"
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
        />
        <Field
          id="new-password"
          label="New password"
          type="password"
          autoComplete="new-password"
          minLength="12"
          maxLength="128"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <Field
          id="confirm-password"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
        />
        <Message error>{error}</Message>
        {saved && <p role="status">Password updated.</p>}
        <button className="button" disabled={busy}>
          {busy ? 'Saving…' : 'Update password'}
        </button>
      </form>
    </section>
  );
}

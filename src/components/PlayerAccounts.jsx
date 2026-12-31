import { useCallback, useEffect, useState } from 'react';
import { Field, Message } from './UI';
import PprcLookup from './PprcLookup';

export default function PlayerAccounts({ service, disabled }) {
  const [players, setPlayers] = useState([]),
    [username, setUsername] = useState('');
  const [query, setQuery] = useState(''),
    [linked, setLinked] = useState(null),
    [team, setTeam] = useState('');
  const [uid, setUid] = useState(''),
    [issued, setIssued] = useState(null),
    [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setPlayers((await service.managePlayers({ action: 'list' })).players);
    } catch (e) {
      setError(e.message);
    }
  }, [service]);
  useEffect(() => {
    if (!disabled) load();
  }, [disabled, load]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setIssued(null);
    try {
      const result = await service.managePlayers({
        action: uid ? 'link' : 'create',
        uid,
        username,
        playerId: linked?.id,
        triaceTeam: team,
      });
      if (result.password) setIssued(result);
      setUsername('');
      setQuery('');
      setLinked(null);
      setTeam('');
      setUid('');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function accountAction(action, player) {
    if (action === 'remove' && !window.confirm(`Remove ${player.username}'s account and sign out its sessions?`))
      return;
    setBusy(true);
    setError('');
    setIssued(null);
    try {
      const result = await service.managePlayers({ action, uid: player.uid });
      if (result.password) setIssued(result);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card pane pane-admins" aria-labelledby="player-accounts-title">
      <h3 id="player-accounts-title">Player accounts</h3>
      <p>Connect a player or captain sign-in to a PPRC profile. Grant team access only to an authorized captain. Manage captain passwords from their registration.</p>
      <Message error>{error}</Message>
      {issued && (
        <div role="status">
          <p>Share this generated password privately. It is shown once.</p>
          <p>
            Username <output aria-label="Issued player username">{issued.username}</output>
          </p>
          <p>
            Password <output aria-label="Issued player password">{issued.password}</output>
          </p>
          <button type="button" className="secondary small" onClick={() => setIssued(null)}>
            Done
          </button>
        </div>
      )}
      <form onSubmit={save}>
        <label>
          Account
          <select value={uid} onChange={(e) => setUid(e.target.value)}>
            <option value="">Create a new account</option>
            {players.map((p) => (
              <option value={p.uid} key={p.uid}>
                {p.username}
              </option>
            ))}
          </select>
        </label>
        {!uid && (
          <Field
            id="player-account-username"
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        )}
        <Field
          id="player-account-search"
          label="Find PPRC player"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLinked(null);
          }}
          required
        />
        <PprcLookup
          query={query}
          linked={linked}
          onPick={(player) => {
            setLinked(player);
            setQuery(player.name);
          }}
          onUnlink={() => setLinked(null)}
        />
        <label>
          TRIACE captain access
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">No team access</option>
            {['A', 'B']
              .flatMap((group) => Array.from({ length: 9 }, (_, i) => group + (i + 1)))
              .map((id) => (
                <option key={id}>{id}</option>
              ))}
          </select>
        </label>
        <button className="button small" disabled={disabled || busy || !linked}>
          {busy ? 'Saving…' : uid ? 'Save link' : 'Create player'}
        </button>
      </form>
      <ul>
        {players.map((p) => (
          <li key={p.uid}>
            {p.username} ({p.role}) · {p.playerId || 'No profile linked'}
            {p.triaceTeam && ` · TRIACE ${p.triaceTeam}`}{' '}
            {p.role === 'player' && <><button
              type="button"
              className="secondary small"
              disabled={disabled || busy}
              onClick={() => accountAction('reset', p)}
            >
              Reset password
            </button>{' '}
            <button
              type="button"
              className="danger small"
              disabled={disabled || busy}
              onClick={() => accountAction('remove', p)}
            >
              Remove
            </button></>}
          </li>
        ))}
      </ul>
    </section>
  );
}

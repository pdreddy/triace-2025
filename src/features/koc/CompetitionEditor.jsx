import { useState } from 'react';
import { Message } from '../../components/UI';

const labels = { season: 'Create season', team: 'Add team', sale: 'Record auction sale', score: 'Record score' };
function TeamSelect({ name, label, teams }) {
  return (
    <label>
      {label}
      <select name={name} required defaultValue="">
        <option value="">Choose a team</option>
        {teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CompetitionEditor({ season, onSave }) {
  const [action, setAction] = useState('season');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const teams = season?.teams || [];
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    for (const key of ['budget', 'price', 'homeScore', 'awayScore'])
      if (key in data) data[key] = Number(data[key]);
    setBusy(true);
    setError('');
    try {
      await onSave({ action, season: season?.id, ...data });
      form.reset();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card">
      <summary>Organizer tools</summary>
      <nav className="subtabs" aria-label="Competition actions">
        {Object.entries(labels).map(([key, label]) => (
          <button
            key={key}
            type="button"
            disabled={busy || (key !== 'season' && (!season || season.archived))}
            className={action === key ? 'active' : ''}
            onClick={() => {
              setAction(key);
              setError('');
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <form onSubmit={submit}>
        <fieldset className="competition-fields" disabled={busy} key={action}>
          {action !== 'score' && (
            <label>
              {{ season: 'Season', team: 'Team', sale: 'Player' }[action]} name
              <input name="name" required maxLength={64} />
            </label>
          )}
          {action === 'team' && (
            <label>
              Auction budget
              <input type="number" name="budget" min="0" required />
            </label>
          )}
          {action === 'sale' && (
            <>
              <TeamSelect name="team" label="Buyer" teams={teams} />
              <label>
                Winning bid
                <input type="number" min="0" name="price" required />
              </label>
            </>
          )}
          {action === 'score' &&
            ['home', 'away'].map((side) => (
              <div key={side}>
                <TeamSelect name={side} label={side === 'home' ? 'Home' : 'Away'} teams={teams} />
                <label>
                  Courts won
                  <input type="number" min="0" max="99" name={side + 'Score'} required />
                </label>
              </div>
            ))}
          <button className="button" type="submit">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </fieldset>
      </form>
      <Message error>{error}</Message>
    </details>
  );
}

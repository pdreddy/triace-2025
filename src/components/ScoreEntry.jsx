import { useState } from 'react';
import { teamName } from './leagueTeams';
import { ScoreForm } from '../features/scoring/ScoreForm.jsx';

export function ScoreEntry({
  fixtures,
  teams,
  admin,
  onSubmit,
  emptyMessage = 'No fixtures are available for score entry.',
}) {
  const [selectedId, setSelectedId] = useState('');
  const selected = fixtures.find((fixture) => fixture.id === selectedId);
  if (!fixtures.length) return <p className="small">{emptyMessage}</p>;
  return (
    <section className="card">
      <div className="field">
        <label htmlFor="score-fixture">Fixture to score</label>
        <select
          id="score-fixture"
          value={selected?.id || ''}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          <option value="">Choose a fixture…</option>
          {fixtures.map((fixture) => (
            <option key={fixture.id} value={fixture.id}>
              {fixture.label || `Round ${fixture.round}`} · {teamName(teams.get(fixture.home))} vs{' '}
              {teamName(teams.get(fixture.away))}
              {fixture.status === 'submitted'
                ? ' · Awaiting approval'
                : fixture.status === 'final'
                  ? ' · Final'
                  : ''}
            </option>
          ))}
        </select>
      </div>
      {selected && (
        <ScoreForm
          key={selected.id}
          fixture={selected}
          teams={teams}
          admin={admin}
          onSubmit={async (entry) => {
            await onSubmit(selected, entry);
            setSelectedId('');
          }}
        />
      )}
    </section>
  );
}
export { canEnterScore } from '../features/scoring/model.js';
export { ScoreForm } from '../features/scoring/ScoreForm.jsx';

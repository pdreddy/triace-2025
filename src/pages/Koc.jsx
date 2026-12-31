import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTournament } from '../hooks/useTournament';
import { EmptyState, Message } from '../components/UI';
import { CompetitionEditor } from '../features/koc/CompetitionEditor';
import { standings, seasonsOf } from '../features/koc/standings.js';

function Competition({ season }) {
  const rows = standings(season);
  return (
    <>
      {rows.length ? (
        <div className="table-wrap">
          <table className="standings">
            <caption>Standings by wins, then court difference</caption>
            <thead>
              <tr>
                <th>Team</th>
                <th>Played</th>
                <th>Wins</th>
                <th>+/−</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name}>
                  <th>{row.name}</th>
                  <td>{row.played}</td>
                  <td>{row.wins}</td>
                  <td>{row.difference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No teams yet.</p>
      )}
      {season.teams.length > 0 && (
        <div className="format-grid">
          {season.teams.map((t) => (
            <article className="card" key={t.id}>
              <h2>{t.name}</h2>
              <p>{t.budget} credits left</p>
              {t.players.map((p) => (
                <p key={p.name}>
                  {p.name} · {p.price}
                </p>
              ))}
            </article>
          ))}
        </div>
      )}
      <h2>Results</h2>
      {season.matches.map((m) => (
        <p key={m.id}>
          {m.home_name}{' '}
          <strong>
            {m.home} – {m.away}
          </strong>{' '}
          {m.away_name}
        </p>
      ))}
      {!season.matches.length && <p>No scores yet.</p>}
    </>
  );
}

export default function Koc() {
  const { service, user } = useTournament();
  const [selected, select] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(
    () =>
      service.subscribeKoc(
        (value) => {
          setData(value);
          setError('');
        },
        (e) => setError(e.message),
      ),
    [service],
  );
  const seasons = data ? seasonsOf(data) : [];
  const season = seasons.find((s) => s.id === selected) || seasons[0];
  async function save(change) {
    const next = await service.manageKoc({ ...change, version: data.version });
    setData(next);
    if (change.action === 'season') select(next.seasons[0].id);
  }
  return (
    <section className="page competition">
      <header className="page-head">
        <p className="eyebrow">PPRC · KOC</p>
        <h1>
          King of the <em>Court</em>
        </h1>
      </header>
      <Message error>{error}</Message>
      {!data && !error && <p role="status">Loading seasons…</p>}
      {data &&
        (user?.admin ? (
          <CompetitionEditor key={season?.id} season={season} onSave={save} />
        ) : (
          <Link to="/admin/login">Organizer sign in</Link>
        ))}
      {season && (
        <>
          <label>
            Season
            <select value={season.id} onChange={(e) => select(e.target.value)}>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.archived ? ' · Archive' : ''}
                </option>
              ))}
            </select>
          </label>
          <Competition season={season} />
        </>
      )}
      {data && !season && (
        <EmptyState icon="trophy" title="No seasons yet.">
          Organizers can create the first season here.
        </EmptyState>
      )}
    </section>
  );
}

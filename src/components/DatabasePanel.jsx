import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Message } from './UI';
import { bundledSeason1, season1Source } from '../data/seasons.js';

const Row = ({ label, children }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

// Admin → PostgreSQL: which project and database paths the app uses, and where Season 1 comes from.
export default function DatabasePanel({ service, data }) {
  const info = service.info || {},
    source = season1Source(data),
    live = data?.legacySeasons?.s1;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const matches = (s) =>
    Object.values(s?.fixtures || {}).reduce((n, tier) => n + Object.keys(tier || {}).length, 0);

  async function importSeason1() {
    if (
      source === 'database' &&
      !window.confirm(`Season 1 already exists at ${info.season1Path}. Replace it with the bundled copy?`)
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await service.importSeason1(bundledSeason1());
      setMessage(`Season 1 saved to ${result.path}. It now loads from the database.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card database-panel" id="admin-database" aria-labelledby="database-title">
      <h2 id="database-title">Tournament database</h2>
      <p className="small">Season 1 can be imported without replacing current teams or fixtures.</p>
      <dl className="kv">
        <Row label="Mode">
          {service.mode}
          {info.emulators ? ' (local emulators)' : ''}
        </Row>
        <Row label="Project">{info.projectId || '—'}</Row>
        <Row label="Season 2 path (live + closed seasons)">
          <code>{info.root || '—'}</code>
        </Row>
        <Row label="Season 1 path">
          <code>{info.season1Path || '—'}</code>
        </Row>
        <Row label="Season 1 source">
          {source === 'database'
            ? `PostgreSQL · ${matches(live)} matches`
            : `Bundled snapshot · ${matches(bundledSeason1())} matches (not in PostgreSQL yet)`}
        </Row>
      </dl>
      <p className="small">
        <Link to="/status">Run the live setup check →</Link>
      </p>
      <div className="card-actions">
        <button className="secondary" type="button" disabled={busy} onClick={importSeason1}>
          {busy
            ? 'Saving…'
            : source === 'database'
              ? 'Replace Season 1 in PostgreSQL'
              : 'Copy Season 1 into PostgreSQL'}
        </button>
      </div>
      <Message error>{error}</Message>
      <Message>{message}</Message>
    </section>
  );
}

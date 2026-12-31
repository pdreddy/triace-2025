import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Message } from './UI';
import { bundledSeason1, season1Source } from '../data/seasons.js';

const host = url => { try { return new URL(url).host; } catch { return url || '—'; } };
const Row = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>;

// Admin → Data: which Supabase project the app uses, and where Season 1 comes from.
export default function DataPanel({ service, data }) {
  const info = service.info || {}, source = season1Source(data), live = data?.legacySeasons?.s1;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const matches = s => Object.values(s?.fixtures || {}).reduce((n, tier) => n + Object.keys(tier || {}).length, 0);

  async function importSeason1() {
    if (source === 'database' && !window.confirm(`Season 1 already exists at ${info.season1Path}. Replace it with the bundled copy?`)) return;
    setBusy(true); setError(''); setMessage('');
    try { const result = await service.importSeason1(bundledSeason1()); setMessage(`Season 1 saved to ${result.path}. It now loads from the database.`); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <section className="card data-panel" id="admin-data" aria-labelledby="data-title">
      <h2 id="data-title">Data &amp; Supabase</h2>
      <p className="small">Season 2 (the live tournament and its closed seasons) and Season 1 (the legacy season) are read from the same Supabase project. The project is set at build time (VITE_SUPABASE_URL).</p>
      <dl className="kv">
        <Row label="Mode">{service.mode}</Row>
        <Row label="Project">{info.projectId || '—'}</Row>
        {info.host && <Row label="Host">{host(info.host)}</Row>}
        <Row label="Season 2 document (live + closed seasons)"><code>{info.root || '—'}</code></Row>
        <Row label="Season 1 location"><code>{info.season1Path || '—'}</code></Row>
        <Row label="Season 1 source">{source === 'database' ? `Database · ${matches(live)} matches` : `Bundled snapshot · ${matches(bundledSeason1())} matches (not in the database yet)`}</Row>
      </dl>
      <p className="small"><Link to="/status">Run the live setup check →</Link> (database, sign-in, the Edge Function)</p>
      <div className="card-actions">
        <button className="secondary" type="button" disabled={busy} onClick={importSeason1}>{busy ? 'Saving…' : source === 'database' ? 'Replace Season 1 in the database' : 'Copy Season 1 into the database'}</button>
      </div>
      <Message error>{error}</Message>
      <Message>{message}</Message>
      {!info.demo && <p className="small">Changed a path? Run <code>npm run rules:generate</code> then <code>npm run rules:deploy</code> so the database rules cover it, and keep the web and functions values equal. The Season 1 import only ever replaces a previous Season 1 import, never other data.</p>}
    </section>
  );
}

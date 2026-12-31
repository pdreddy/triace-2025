import { useState, useMemo } from 'react';
import { usePlayerList } from './usePlayerList.js';
import { EmptyState, VerifiedSeal } from '../../components/UI';
import { PlayerFilters } from './PlayerFilters.jsx';
import { Link } from 'react-router-dom';
import { clubName, pair } from './format.js';

// Every player in the shared PPRC list (KOC and Triace), with search and a club filter.
export function PprcDirectory() {
  const state = usePlayerList();
  const [query, setQuery] = useState(''),
    [club, setClub] = useState('all');
  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      state.list
        .filter(
          (p) => (club === 'all' || (p.clubs || []).includes(club)) && (!q || p.name.toLowerCase().includes(q)),
        )
        .sort((a, b) => b.overall - a.overall),
    [state.list, q, club],
  );
  return (
    <>
      {state.error && (
        <EmptyState icon="user" title="Could not load the players.">
          {state.error}{' '}
          <button className="secondary small" onClick={state.retry}>
            Retry
          </button>
        </EmptyState>
      )}
      {state.loading && (
        <div className="page-loading" aria-busy="true">
          <span className="spinner" /> Loading players…
        </div>
      )}
      {!state.loading && !state.error && (
        <>
          <PlayerFilters query={query} setQuery={setQuery} club={club} setClub={setClub}></PlayerFilters>
          <p className="small" role="status">
            {rows.length} of {state.list.length} PPRC players. Right: PPRC singles / doubles, then UTR singles /
            doubles.
          </p>
          <ul className="history" data-testid="pprc-list">
            {rows.map((p, i) => (
              <li key={p.id}>
                <span className="history-result">{i + 1}</span>
                <div>
                  <Link to={`/pprc/${p.id}`}>
                    <b>{p.name}</b>
                  </Link>
                  {p.played > 5 && (
                    <span className="verified-name" title="PPRC verified">
                      <VerifiedSeal />{' '}
                      <b className="verified-rating" title="PPRC singles and doubles">
                        S {Number.isFinite(p.singles) ? p.singles.toFixed(2) : '—'} · D{' '}
                        {Number.isFinite(p.doubles) ? p.doubles.toFixed(2) : '—'}
                      </b>
                    </span>
                  )}{' '}
                  <span className="muted">
                    · {(p.clubs || []).map(clubName).join(' · ')} · {p.played}{' '}
                    {p.played === 1 ? 'match' : 'matches'}
                  </span>
                </div>
                <em title="PPRC singles / doubles">{pair(p.singles, p.doubles)}</em>
                <small className="muted" title="UTR singles / doubles">
                  UTR {pair(p.utr?.singles, p.utr?.doubles)}
                </small>
              </li>
            ))}
          </ul>
          {!rows.length && <EmptyState icon="user" title="No players match." />}
        </>
      )}
    </>
  );
}

import { METRICS } from '@pprc/core/rankings.js';
import { PlayerFilters } from './PlayerFilters.jsx';

function RankingFilters({ metric, setMetric, query, setQuery, club, setClub, verifiedOnly, setVerifiedOnly }) {
  return (
    <>
      <nav className="subtabs" aria-label="Rating">
        {Object.entries(METRICS).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={metric === id ? 'active' : ''}
            aria-pressed={metric === id}
            onClick={() => setMetric(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <PlayerFilters query={query} setQuery={setQuery} club={club} setClub={setClub}>
        <label className="checkbox">
          <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
          <span>Verified players only</span>
        </label>
      </PlayerFilters>
    </>
  );
}

export { RankingFilters };

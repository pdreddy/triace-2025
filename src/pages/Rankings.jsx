import { useState, useMemo } from 'react';
import { usePlayerList } from '../features/ratings/usePlayerList.js';
import { rankPlayers } from '@pprc/core/rankings.js';
import { RankingFilters } from '../features/ratings/RankingFilters.jsx';
import { EmptyState } from '../components/UI';
import { RankingResults } from '../features/ratings/RankingResults.jsx';

// The PPRC leaderboard: every player in the shared list, by overall, singles or doubles rating.
export default function Rankings() {
  const state = usePlayerList();
  const [metric, setMetric] = useState('overall'),
    [club, setClub] = useState('all'),
    [verifiedOnly, setVerifiedOnly] = useState(true),
    [query, setQuery] = useState('');
  const rows = useMemo(
    () => rankPlayers(state.list, { metric, club, verifiedOnly, query }),
    [state.list, metric, club, verifiedOnly, query],
  );
  return (
    <section className="page rankings-screen">
      <header className="page-head">
        <p className="eyebrow">PPRC · every club</p>
        <h1>
          The <em>rankings.</em>
        </h1>
        <p>
          Overall is the average of a player’s singles and doubles ratings. Only verified players (more than 5
          rated courts) are ranked unless you switch that off.
        </p>
      </header>
      <RankingFilters
        metric={metric}
        setMetric={setMetric}
        query={query}
        setQuery={setQuery}
        club={club}
        setClub={setClub}
        verifiedOnly={verifiedOnly}
        setVerifiedOnly={setVerifiedOnly}
      />
      {state.loading && (
        <div className="page-loading" aria-busy="true">
          <span className="spinner" /> Loading the rankings…
        </div>
      )}
      {state.error && (
        <EmptyState icon="user" title="Could not load the rankings.">
          {state.error}{' '}
          <button className="secondary small" onClick={state.retry}>
            Retry
          </button>
        </EmptyState>
      )}
      {!state.loading && !state.error && (
        <>
          <RankingResults rows={rows} metric={metric} />
        </>
      )}
    </section>
  );
}

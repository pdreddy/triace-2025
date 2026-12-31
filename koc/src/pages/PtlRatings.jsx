import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildPtlRatings } from '../utils/ptlRating';
import { buildPerformerFlavors } from '../utils/ptrx';
import { UTR_RATINGS, matchUtrRating } from '../data/utrRatings';

function formatRating(value) {
  return value == null ? '—' : Number(value).toFixed(2);
}



function RatingRows({ players, startRank = 1, highlightQualifiers = true }) {
  return players.map((player, idx) => {
    const rank = startRank + idx;
    const deltaClass = player.ratingDelta > 0 ? 'win' : player.ratingDelta < 0 ? 'lose' : 'tie';
    return (
      <tr key={`${player.teamAbbr}-${player.name}`} className={highlightQualifiers && rank <= 8 && player.courts > 0 ? 'q' : ''} data-testid={`ptl-player-${player.name}`}>
        <td className="rank" data-label="#">{rank}</td>
        <td data-label="Player" className="ptl-cell-player">
          <strong>{player.name}</strong>
          {player.aliases?.length > 0 && <div className="muted" style={{ fontSize: '.72rem' }}>aliases: {player.aliases.join(', ')}</div>}
          {!player.hasUtrLookup && <div className="muted" style={{ fontSize: '.72rem' }}>Needs UTR name mapping</div>}
        </td>
        <td data-label="Team"><span className="tag">{player.teamAbbr}</span></td>
        <td data-label="UTR S">{formatRating(player.currentSinglesUtr)}</td>
        <td data-label="PTRX S"><strong className="ptl-rating-value">{formatRating(player.ptlSinglesRating)}</strong></td>
        <td data-label="UTR D">{formatRating(player.currentDoublesUtr)}</td>
        <td data-label="PTRX D"><strong className="ptl-rating-value">{formatRating(player.ptlDoublesRating)}</strong></td>
        <td data-label="Δ S/D"><span className={`tag ${deltaClass}`}>{player.singlesRatingDelta > 0 ? '+' : ''}{formatRating(player.singlesRatingDelta)}/{player.doublesRatingDelta > 0 ? '+' : ''}{formatRating(player.doublesRatingDelta)}</span></td>
        <td data-label="W-L">{player.wins}-{player.losses}</td>
        <td data-label="Win%">{player.winPct}%</td>
        <td data-label="S/D">{player.singles}/{player.doubles}</td>
        <td data-label="G±">{player.gameDiff > 0 ? `+${player.gameDiff}` : player.gameDiff}</td>
      </tr>
    );
  });
}

function RatingTable({ players, emptyText, startRank = 1, highlightQualifiers = true, testid = 'ptl-ratings-table' }) {
  const [compact, setCompact] = useState(true);
  return (
    <div>
      <div className="ptl-mobile-view-controls" aria-label="PTRX table view">
        <span>{compact ? 'Summary columns' : 'All rating columns'}</span>
        <button type="button" className="btn small ghost" onClick={() => setCompact(value => !value)}>{compact ? 'Detailed table' : 'Summary view'}</button>
      </div>
      {!compact && <p className="ptl-mobile-scroll-hint">Swipe sideways to see every rating column →</p>}
      <div className="table-wrap">
      <table className={`std ptl-table ptl-rating-table${compact ? ' compact-mobile' : ''}`} data-testid={testid}>
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th>Team</th>
            <th>UTR S</th>
            <th>PTRX S</th>
            <th>UTR D</th>
            <th>PTRX D</th>
            <th>Δ S/D</th>
            <th>W-L</th>
            <th>Win%</th>
            <th>S/D</th>
            <th>G±</th>
          </tr>
        </thead>
        <tbody>
          {players.length === 0 && <tr><td colSpan="12" className="center muted">{emptyText}</td></tr>}
          <RatingRows players={players} startRank={startRank} highlightQualifiers={highlightQualifiers} />
        </tbody>
      </table>
      </div>
    </div>
  );
}

function collectLegacyNames(matches, lookupRows) {
  const names = new Map();
  (matches || []).forEach(match => {
    (match.lines || []).forEach(line => {
      [...(line.players?.team1 || []), ...(line.players?.team2 || [])].forEach(name => {
        const clean = String(name || '').trim();
        if (!clean) return;
        if (!names.has(clean)) names.set(clean, { name: clean, count: 0 });
        names.get(clean).count += 1;
      });
    });
  });
  const mapped = Array.from(names.values()).map(item => {
    const match = matchUtrRating(item.name, lookupRows);
    return {
      ...item,
      matchedName: match?.row.fullName || '',
      singlesUtr: match?.row.singlesUtr ?? null,
      doublesUtr: match?.row.doublesUtr ?? null,
      confidence: match ? Math.round(match.score * 100) : 0,
      reason: match?.reason || 'Needs manual mapping'
    };
  });
  const matchedCounts = mapped.reduce((acc, row) => {
    if (row.matchedName) acc[row.matchedName] = (acc[row.matchedName] || 0) + 1;
    return acc;
  }, {});
  return mapped.map(row => ({ ...row, duplicateMappedName: row.matchedName && matchedCounts[row.matchedName] > 1 }))
    .sort((a, b) => a.confidence - b.confidence || a.name.localeCompare(b.name));
}

const FLAVORS = [
  { key: 'singles', icon: '🎯', title: 'Top Singles', blurb: 'Highest singles PTRX', metric: (r) => Number(r.rating).toFixed(2), sub: (r) => `${r.wins}-${r.losses} · ${r.winPct}%` },
  { key: 'doubles', icon: '🤝', title: 'Top Doubles', blurb: 'Highest doubles PTRX', metric: (r) => Number(r.rating).toFixed(2), sub: (r) => `${r.wins}-${r.losses} · ${r.winPct}%` },
  { key: 'consistent', icon: '🎛️', title: 'Most Consistent', blurb: 'Steadiest court-by-court level', metric: (r) => `${r.consistency}`, sub: (r) => `PTRX ${Number(r.rating).toFixed(2)} · ${r.winPct}%` },
  { key: 'improved', icon: '📈', title: 'Biggest Risers', blurb: 'PTRX gained over seed UTR', metric: (r) => `${r.delta > 0 ? '+' : ''}${Number(r.delta).toFixed(2)}`, sub: (r) => `PTRX ${Number(r.rating).toFixed(2)}` },
  { key: 'giantKiller', icon: '🐉', title: 'Giant Killers', blurb: 'Wins over higher-rated players', metric: (r) => `+${Number(r.upset).toFixed(1)}`, sub: (r) => `${r.wins}-${r.losses} · PTRX ${Number(r.rating).toFixed(2)}` },
  { key: 'form', icon: '🔥', title: 'Hot Form', blurb: 'Current win streak', metric: (r) => (r.streak > 0 ? `W${r.streak}` : r.streak < 0 ? `L${Math.abs(r.streak)}` : '—'), sub: (r) => `${r.winPct}% recent` },
  { key: 'ironman', icon: '💪', title: 'Workhorse', blurb: 'Most courts played this season', metric: (r) => `${r.courts}`, sub: (r) => `${r.wins}-${r.losses} · ${r.winPct}%` },
  { key: 'cooling', icon: '🥶', title: 'Cooling Off', blurb: 'Biggest drop below seed UTR', metric: (r) => `${Number(r.delta).toFixed(2)}`, sub: (r) => `PTRX ${Number(r.rating).toFixed(2)} · ${r.winPct}%` },
  { key: 'clutch', icon: '🧊', title: 'Clutch', blurb: 'Win rate in tight courts (≤2 games)', metric: (r) => `${r.winPct}%`, sub: (r) => `${r.wins}-${r.losses} in ${r.courts} tight courts` }
];

const MEDALS = ['🥇', '🥈', '🥉'];

function PerformerDetailPanel({ flavor, row, average = 0 }) {
  if (!row) return null;
  const total = (row.wins || 0) + (row.losses || 0);
  const winPct = Number(row.winPct || 0);
  const rating = row.rating != null ? Number(row.rating).toFixed(2) : '—';
  const delta = row.delta != null ? `${row.delta > 0 ? '+' : ''}${Number(row.delta).toFixed(2)}` : '—';
  const vsAverage = row.rating != null && average ? Number(row.rating - average).toFixed(2) : '—';
  return (
    <div className="performer-detail-panel" data-testid={`performer-detail-${flavor.key}`}>
      <div>
        <span>Rating signal</span>
        <strong>{rating}</strong>
        <small>{flavor.title}</small>
      </div>
      <div>
        <span>Record</span>
        <strong>{row.wins || 0}-{row.losses || 0}</strong>
        <small>{total} rated court{total === 1 ? '' : 's'}</small>
      </div>
      <div>
        <span>Win rate</span>
        <strong>{winPct}%</strong>
        <small>{row.note || flavor.blurb}</small>
      </div>
      <div>
        <span>Vs category avg</span>
        <strong>{vsAverage === '—' ? '—' : `${Number(vsAverage) >= 0 ? '+' : ''}${vsAverage}`}</strong>
        <small>Compared with visible leaders</small>
      </div>
      <div>
        <span>Recent form</span>
        <strong>{row.streak > 0 ? `W${row.streak}` : row.streak < 0 ? `L${Math.abs(row.streak)}` : '—'}</strong>
        <small>Current streak signal</small>
      </div>
      <div>
        <span>Why ranked</span>
        <strong>{
          flavor.key === 'form' ? (row.streak > 0 ? `W${row.streak}` : row.streak < 0 ? `L${Math.abs(row.streak)}` : '—')
          : flavor.key === 'clutch' ? `${row.wins}-${row.losses}`
          : flavor.key === 'ironman' ? `${row.courts} courts`
          : delta
        }</strong>
        <small>{
          flavor.key === 'giantKiller' ? `Upset +${Number(row.upset || 0).toFixed(1)}`
          : flavor.key === 'clutch' ? `${row.courts} tight courts (≤2 games)`
          : flavor.blurb
        }</small>
      </div>
      <Link className="performer-profile-link app-link-btn" to={`/players?p=${encodeURIComponent(row.name)}`}>Open player profile →</Link>
    </div>
  );
}

function PerformerDashboard({ flavors }) {
  const [openKey, setOpenKey] = useState('');
  const [selected, setSelected] = useState({});
  const anyData = FLAVORS.some((f) => (flavors[f.key] || []).length > 0);
  if (!anyData) {
    return <div className="card center muted" data-testid="performers-empty">No performances rated yet. Best performers appear once approved match scores are in.</div>;
  }

  const spotlightFlavor = FLAVORS.find(f => (flavors[f.key] || []).length > 0) || FLAVORS[0];
  const spotlight = (flavors[spotlightFlavor.key] || [])[0];
  const getActiveRow = (flavor) => {
    const rows = flavors[flavor.key] || [];
    const idx = selected[flavor.key] ?? 0;
    return rows[idx] || rows[0] || null;
  };

  return (
    <section className="performer-lab" data-testid="performer-dashboard">
      {spotlight && (
        <article className="performer-spotlight app-hero" data-testid="performer-spotlight">
          <div>
            <span className="performer-lab-kicker">Best performer spotlight</span>
            <h2>{spotlight.name}</h2>
            <p>{spotlight.teamName || 'Free agent'} · {spotlightFlavor.title} · {spotlightFlavor.sub(spotlight)}</p>
          </div>
          <div className="performer-spotlight-score">
            <span>{spotlightFlavor.icon}</span>
            <strong>{spotlightFlavor.metric(spotlight)}</strong>
            <small>{spotlightFlavor.blurb}</small>
          </div>
        </article>
      )}

      <div className="performer-grid performer-grid-v2">
        {FLAVORS.map((f, cardIndex) => {
          const rows = flavors[f.key] || [];
          const activeRow = getActiveRow(f);
          const average = rows.length ? rows.reduce((sum, row) => sum + Number(row.rating || 0), 0) / rows.length : 0;
          const expanded = openKey === f.key;
          return (
            <section className={`performer-card-v2 app-card performer-${f.key} tone-${cardIndex % 4}`} key={f.key} data-testid={`performer-${f.key}`} role="button" tabIndex={0} onClick={() => activeRow && setOpenKey(expanded ? '' : f.key)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && activeRow) { e.preventDefault(); setOpenKey(expanded ? '' : f.key); } }}>
              <header className="performer-card-v2-head">
                <span className="performer-icon-v2" aria-hidden="true">{f.icon}</span>
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.blurb}</p>
                  <small className="performer-view-hint">Tap anywhere for details</small>
                </div>
              </header>

              {activeRow && (
                <button
                  type="button"
                  className="performer-leader-button"
                  onClick={(e) => { e.stopPropagation(); setOpenKey(expanded ? '' : f.key); }}
                  aria-expanded={expanded}
                  data-testid={`performer-open-${f.key}`}
                >
                  <span>
                    <strong title={activeRow.name}>{activeRow.name}</strong>
                    <small title={activeRow.teamName || 'Free agent'}>{activeRow.teamName || 'Free agent'}</small>
                  </span>
                  <em>{f.metric(activeRow)}</em>
                  <small className="performer-why-chip">{f.blurb}</small>
                  <small className="performer-detail-affordance">{expanded ? 'Hide details' : 'View details'}</small>
                </button>
              )}

              {rows.length === 0 ? <p className="hint">Not enough matches yet.</p> : (
                <ol className="performer-list-v2">
                  {rows.slice(0, 4).map((r, i) => (
                    <li key={`${f.key}-${r.name}`}>
                      <button
                        type="button"
                        className={(selected[f.key] ?? 0) === i ? 'active' : ''}
                        onClick={(e) => { e.stopPropagation(); setSelected(prev => ({ ...prev, [f.key]: i })); setOpenKey(f.key); }}
                        data-testid={`performer-pick-${f.key}-${i}`}
                      >
                        <span className="performer-rank-v2" aria-hidden="true">{MEDALS[i] || `#${i + 1}`}</span>
                        <span className="performer-who-v2"><strong title={r.name}>{r.name}</strong><small title={r.teamName || 'Free agent'}>{r.teamName || 'Free agent'}</small></span>
                        <span className="performer-metric-v2"><strong>{f.metric(r)}</strong><small>{f.sub(r)}</small></span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}

              {expanded && <div onClick={(e) => e.stopPropagation()}><PerformerDetailPanel flavor={f} row={activeRow} average={average} /></div>}
            </section>
          );
        })}
      </div>
    </section>
  );
}

export default function PtlRatings({ teams, matches, previousMatches = [], ratingLookup = {} }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('performers');
  const flavors = useMemo(() => buildPerformerFlavors(teams, matches), [teams, matches]);
  const lookupRows = useMemo(() => {
    const entries = Object.entries(ratingLookup || {});
    const rows = entries.map(([id, row]) => ({ _id: id, ...(row || {}) }));
    return rows.length > 0 ? rows : UTR_RATINGS;
  }, [ratingLookup]);
  const ratingMatches = useMemo(() => [
    ...(previousMatches || []).map(match => ({ ...match, source: match.source || 'KOC2DB' })),
    ...(matches || []).map(match => ({ ...match, source: match.source || 'KOC3' }))
  ], [matches, previousMatches]);
  const ratings = useMemo(() => buildPtlRatings(teams, ratingMatches, lookupRows), [teams, ratingMatches, lookupRows]);
  const legacyNameMap = useMemo(() => collectLegacyNames(previousMatches, lookupRows), [previousMatches, lookupRows]);
  const filtered = ratings.filter(player =>
    !q || `${player.name} ${player.team} ${player.teamAbbr}`.toLowerCase().includes(q.toLowerCase())
  );

  const mappedPlayers = filtered.filter(player => player.hasUtrLookup);
  const unmappedPlayers = filtered.filter(player => !player.hasUtrLookup);
  const activeCount = ratings.filter(player => player.courts > 0).length;
  const unmappedCount = ratings.filter(player => !player.hasUtrLookup).length;
  const leader = ratings.find(player => player.courts > 0 && player.hasUtrLookup) || ratings.find(player => player.courts > 0);



  return (
    <main className="container ptl-page-v2 app-section court-mode" data-testid="performers-page">
      <div className="page-title ptl-hero">
        <div>
          <h1>PTRX Index</h1>
          <p>One PTRX performance index using KOC3 plus pulled KOC2DB history.</p>
        </div>
        <div className="ptl-hero-stat">
          <span>Leader</span>
          <strong>{leader ? leader.name : '—'}</strong>
          <small>{leader ? formatRating(leader.ptlRating) : 'No scores yet'}</small>
        </div>
      </div>

      <div className="ptl-summary">
        <div className="card ptl-info-card">
          <span className="ptl-kicker">Algorithm</span>
          <h2>How PTRX works</h2>
          <p>
            PTRX starts singles and doubles separately from the UTR table when available, otherwise from 3.50.
            Singles courts update only the singles PTRX index; doubles courts update only the doubles PTRX index using
            the average index of the opposing pair. Previous season matches are pulled from /KOC2DB.
          </p>
        </div>
        <div className="card ptl-metric">
          <span>Rated players</span>
          <strong>{activeCount}</strong>
          <small>{ratingMatches.length} matches · {unmappedCount} need mapping</small>
        </div>
      </div>

      <input
        className="input"
        placeholder="🔍 Search player or team..."
        value={q}
        onChange={e => setQ(e.target.value)}
        data-testid="ptl-search"
        style={{ marginBottom: '.7rem' }}
      />

      <div className="tabs">
        <button className={`tab ${tab === 'performers' ? 'active' : ''}`} onClick={() => setTab('performers')} data-testid="ptl-tab-performers">Best Performers</button>
        <button className={`tab ${tab === 'ratings' ? 'active' : ''}`} onClick={() => setTab('ratings')} data-testid="ptl-tab-ratings">PTRX Index</button>
        <button className={`tab ${tab === 'lookup' ? 'active' : ''}`} onClick={() => setTab('lookup')} data-testid="ptl-tab-lookup">UTR Lookup</button>
        <button className={`tab ${tab === 'koc2map' ? 'active' : ''}`} onClick={() => setTab('koc2map')} data-testid="ptl-tab-koc2map">KOC2 Map</button>
      </div>

      {tab === 'performers' && <PerformerDashboard flavors={flavors} />}

      {tab === 'lookup' && (
        <div className="card">
          <h2>Stored Player Rating Lookup</h2>
          <p className="hint">This table is seeded into Firebase at {`/${'koc_s3/playerRatings'}`} and used to match KOC2DB names.</p>
          <p className="ptl-mobile-scroll-hint">Swipe sideways to see every lookup column →</p>
          <div className="table-wrap">
            <table className="std ptl-table" data-testid="ptl-lookup-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Singles UTR</th>
                  <th>Status</th>
                  <th>Doubles UTR</th>
                  <th>Doubles Status</th>
                </tr>
              </thead>
              <tbody>
                {lookupRows.map(row => (
                  <tr key={row.fullName}>
                    <td><strong>{row.fullName}</strong></td>
                    <td>{formatRating(row.singlesUtr)}</td>
                    <td>{row.singlesStatus || '—'}</td>
                    <td>{formatRating(row.doublesUtr)}</td>
                    <td>{row.verifiedDoublesStatus || row.doublesStatus || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'koc2map' && (
        <div className="card">
          <h2>KOC2DB Name Mapping</h2>
          <p className="hint">Partial matches from previous-season names to the stored UTR lookup. Duplicate mapped names are highlighted so aliases can be cleaned up.</p>
          <p className="ptl-mobile-scroll-hint">Swipe sideways to see every mapping column →</p>
          <div className="table-wrap">
            <table className="std ptl-table" data-testid="ptl-koc2-map-table">
              <thead>
                <tr>
                  <th>KOC2 name</th>
                  <th>Plays</th>
                  <th>Mapped UTR player</th>
                  <th>Confidence</th>
                  <th>Reason</th>
                  <th>UTR S</th>
                  <th>UTR D</th>
                </tr>
              </thead>
              <tbody>
                {legacyNameMap.length === 0 && <tr><td colSpan="7" className="center muted">No KOC2DB player names loaded yet</td></tr>}
                {legacyNameMap.map(row => (
                  <tr key={row.name} className={row.duplicateMappedName ? 'q' : ''}>
                    <td><strong>{row.name}</strong></td>
                    <td>{row.count}</td>
                    <td>{row.matchedName || '—'}</td>
                    <td><span className={`tag ${row.confidence >= 90 ? 'win' : row.confidence >= 72 ? 'tie' : 'lose'}`}>{row.confidence}%</span></td>
                    <td>{row.duplicateMappedName ? `${row.reason} · duplicate alias` : row.reason}</td>
                    <td>{formatRating(row.singlesUtr)}</td>
                    <td>{formatRating(row.doublesUtr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}


      {tab === 'ratings' && (
        <>
          <div className="card">
            <h2>Mapped PTRX Index <span className="muted" style={{ fontWeight: 500, fontSize: '.85rem' }}>· matched to UTR names</span></h2>
            <RatingTable players={mappedPlayers} emptyText="No mapped players found" />
            <p className="hint">PTRX = PPRC Tennis Rating Index. UTR S/D come from the provided lookup table; PTRX S/D are KOC-only singles and doubles performance indexes.</p>
          </div>

          {unmappedPlayers.length > 0 && (
            <div className="card ptl-unmapped-card" data-testid="ptl-unmapped-card">
              <h2>Needs Name Mapping <span className="muted" style={{ fontWeight: 500, fontSize: '.85rem' }}>· not found in UTR lookup</span></h2>
              <p className="hint">These players are kept below the main mapped group because their current or legacy match name did not resolve to a stored UTR player. Ask a SUPER_ADMIN to map the source name to an actual UTR player to move them into the mapped table.</p>
              <RatingTable
                players={unmappedPlayers}
                emptyText="All players are mapped"
                startRank={mappedPlayers.length + 1}
                highlightQualifiers={false}
                testid="ptl-unmapped-table"
              />
            </div>
          )}
        </>
      )}
    </main>
  );
}

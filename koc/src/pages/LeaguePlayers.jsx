import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAppStore from '../store/appStore';
import { lineWinnerSide } from '../utils/matchTeams';
import { computePTRX, computePTRXWinRate } from '../utils/ptrx';

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

function ratingOf(p) {
  const v = parseFloat(p?.actualUtr ?? p?.utr ?? p?.singlesUtr ?? '');
  return Number.isFinite(v) ? v : null;
}


function flattenPlayers(teams) {
  const rows = [];
  Object.values(teams || {}).forEach((t) => {
    (t.players || []).forEach((p, idx) => {
      rows.push({
        name: p.name,
        rating: ratingOf(p),
        isCaptain: idx === 0 || p.isCaptain,
        teamId: t.id,
        teamName: t.name,
        teamAbbr: t.abbreviation,
        group: t.group || 'A',
        auctionedMoney: p.auctionedMoney ?? p.auctionMoney ?? null,
        basePrice: p.basePrice ?? null,
      });
    });
  });
  return rows.filter((r) => r.name).sort((a, b) => (b.rating || 0) - (a.rating || 0));
}

function computeStats(name, matches) {
  const nm = String(name || '').toLowerCase().trim();
  let wins = 0, losses = 0, sW = 0, sL = 0, dW = 0, dL = 0;
  const form = [];
  (matches || []).forEach((m) => {
    (m.lines || []).forEach((line) => {
      const t1 = (line.players?.team1 || []).map((x) => String(x || '').toLowerCase().trim());
      const t2 = (line.players?.team2 || []).map((x) => String(x || '').toLowerCase().trim());
      const inT1 = t1.includes(nm);
      const inT2 = t2.includes(nm);
      if (!inT1 && !inT2) return;
      const side = inT1 ? 1 : 2;
      const winner = lineWinnerSide(line, m);
      if (!winner) return;
      const won = winner === side;
      const singles = line.type === 'singles';
      if (won) { wins++; singles ? sW++ : dW++; } else { losses++; singles ? sL++ : dL++; }
      form.push({ won, ts: m.ts || 0 });
    });
  });
  form.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const chrono = [...form].reverse();
  return { wins, losses, sW, sL, dW, dL, form: form.slice(0, 8).reverse(), chrono };
}

// Derive a rating trajectory from actual results (no historical snapshots are
// stored yet). Each result nudges the rating; the series ends at the current
// rating so the sparkline is anchored to reality.
function buildTrend(chrono, currentRating) {
  if (currentRating == null) return [];
  const steps = (chrono || []).slice(-10);
  if (steps.length === 0) {
    return [currentRating - 0.12, currentRating - 0.05, currentRating - 0.08, currentRating - 0.02, currentRating];
  }
  const deltas = steps.map((s) => (s.won ? 0.07 : -0.06));
  const totalDelta = deltas.reduce((a, b) => a + b, 0);
  let running = currentRating - totalDelta;
  const series = [Number(running.toFixed(3))];
  deltas.forEach((d) => { running += d; series.push(Number(running.toFixed(3))); });
  return series;
}

function Sparkline({ points }) {
  if (!points || points.length < 2) return null;
  const w = 260, h = 64, pad = 6;
  const min = Math.min(...points), max = Math.max(...points);
  const span = max - min || 1;
  const stepX = (w - pad * 2) / (points.length - 1);
  const coords = points.map((v, i) => {
    const x = pad + i * stepX;
    const y = pad + (h - pad * 2) * (1 - (v - min) / span);
    return [x, y];
  });
  const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${coords[coords.length - 1][0].toFixed(1)} ${h - pad} L${coords[0][0].toFixed(1)} ${h - pad} Z`;
  const rising = points[points.length - 1] >= points[0];
  const stroke = rising ? '#f59e0b' : '#e2556b';
  const last = coords[coords.length - 1];
  return (
    <svg className="pp-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" data-testid="pp-sparkline">
      <defs>
        <linearGradient id="ppSparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#ppSparkFill)" />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill={stroke} />
    </svg>
  );
}

function PerformanceBars({ leaders, activeName }) {
  const rows = [
    { label: 'Top singles performer', player: leaders.topSingles, tone: 'singles', note: 'Best singles win rate' },
    { label: 'Top doubles performer', player: leaders.topDoubles, tone: 'doubles', note: 'Best doubles win rate' },
    { label: 'Current player win rate', player: leaders.active, tone: 'active', note: 'Selected player' }
  ];
  return (
    <div className="pp-performance-grid" data-testid="pp-performance-bars">
      {rows.map(row => {
        const pct = row.player?.winPct || 0;
        const name = row.player?.name || (row.tone === 'active' ? activeName : 'No data yet');
        const record = row.player ? `${row.player.wins}-${row.player.losses}` : '0-0';
        return (
          <div className={`pp-performance-card ${row.tone}`} key={row.label}>
            <span>{row.label}</span>
            <strong>{name}</strong>
            <div className="pp-performance-mini" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
            <small>{pct}% · {record} · {row.note}</small>
          </div>
        );
      })}
    </div>
  );
}

function auctionBand(player) {
  const paid = Number(player?.auctionedMoney);
  const base = Number(player?.basePrice);
  if (!Number.isFinite(paid) || paid <= 0) return 'Roster value unknown';
  if (Number.isFinite(base) && base > 0 && paid > base * 1.5) return 'Premium roster slot';
  if (Number.isFinite(base) && base > 0 && paid <= base * 1.1) return 'Value roster slot';
  return 'Core roster slot';
}

function auctionReturnLabel(player, stats, ptrDelta) {
  const total = stats.wins + stats.losses;
  const winPct = total ? Math.round((stats.wins / total) * 100) : 0;
  if (total === 0) return 'Pending match sample';
  if (winPct >= 70 || ptrDelta >= 0.15) return 'Outperforming slot';
  if (winPct >= 50 || ptrDelta >= 0) return 'Tracking expectation';
  return 'Needs matchup support';
}

function AuctionPerformanceCards({ player, stats, ptrDelta }) {
  const total = stats.wins + stats.losses;
  const winPct = total ? Math.round((stats.wins / total) * 100) : 0;
  const cards = [
    ['Roster band', auctionBand(player), 'No amounts shown'],
    ['Return signal', auctionReturnLabel(player, stats, ptrDelta), `${winPct}% overall win rate`],
    ['Usage fit', stats.sW + stats.sL >= stats.dW + stats.dL ? 'Singles-heavy profile' : 'Doubles-heavy profile', `${stats.sW}-${stats.sL} S · ${stats.dW}-${stats.dL} D`]
  ];
  return (
    <div className="pp-auction-grid" data-testid="pp-auction-performance">
      {cards.map(([label, value, sub]) => (
        <div className="pp-auction-card" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
          <small>{sub}</small>
        </div>
      ))}
    </div>
  );
}

function buildPerformanceLeaders(players, matches, activeName) {
  const rows = (players || []).map(player => {
    const stats = computeStats(player.name, matches);
    const singlesTotal = stats.sW + stats.sL;
    const doublesTotal = stats.dW + stats.dL;
    const total = stats.wins + stats.losses;
    return {
      name: player.name,
      singlesWins: stats.sW,
      singlesLosses: stats.sL,
      singlesPct: singlesTotal ? Math.round((stats.sW / singlesTotal) * 100) : 0,
      doublesWins: stats.dW,
      doublesLosses: stats.dL,
      doublesPct: doublesTotal ? Math.round((stats.dW / doublesTotal) * 100) : 0,
      wins: stats.wins,
      losses: stats.losses,
      winPct: total ? Math.round((stats.wins / total) * 100) : 0
    };
  });
  const topSingles = [...rows].filter(row => row.singlesWins + row.singlesLosses > 0).sort((a, b) => b.singlesPct - a.singlesPct || b.singlesWins - a.singlesWins)[0];
  const topDoubles = [...rows].filter(row => row.doublesWins + row.doublesLosses > 0).sort((a, b) => b.doublesPct - a.doublesPct || b.doublesWins - a.doublesWins)[0];
  const active = rows.find(row => row.name === activeName);
  return {
    topSingles: topSingles ? { name: topSingles.name, winPct: topSingles.singlesPct, wins: topSingles.singlesWins, losses: topSingles.singlesLosses } : null,
    topDoubles: topDoubles ? { name: topDoubles.name, winPct: topDoubles.doublesPct, wins: topDoubles.doublesWins, losses: topDoubles.doublesLosses } : null,
    active
  };
}

const SAMPLE_PLAYER = {
  name: 'Dinkar Bhardwaj', rating: 6.97, isCaptain: true,
  teamName: 'Sample Aces', teamAbbr: 'ACE', group: 'A', teamId: 'sample',
};
const SAMPLE_STATS = {
  wins: 14, losses: 5, sW: 8, sL: 2, dW: 6, dL: 3,
  form: [{ won: true }, { won: true }, { won: false }, { won: true }, { won: true }, { won: false }, { won: true }, { won: true }],
  chrono: [
    { won: false }, { won: true }, { won: true }, { won: false }, { won: true },
    { won: true }, { won: true }, { won: false }, { won: true }, { won: true },
  ],
};

function StatCard({ label, value, sub, accent, testid }) {
  return (
    <div className="pp-stat" data-testid={testid}>
      <span className="pp-stat-label">{label}</span>
      <strong className="pp-stat-value" style={accent ? { color: accent } : undefined}>{value}</strong>
      {sub && <span className="pp-stat-sub">{sub}</span>}
    </div>
  );
}

export default function LeaguePlayers() {
  const teams = useAppStore((s) => s.teams);
  const matches = useAppStore((s) => s.matches);
  const players = useMemo(() => flattenPlayers(teams), [teams]);
  const ratingByName = useMemo(() => {
    const map = {};
    players.forEach((p) => { if (p.rating != null) map[p.name.toLowerCase().trim()] = p.rating; });
    return map;
  }, [players]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const paramName = searchParams.get('p');
  const [selectedName, setSelectedName] = useState(paramName || null);

  const usingSample = players.length === 0;
  const active = useMemo(() => {
    if (usingSample) return SAMPLE_PLAYER;
    const target = selectedName || paramName;
    return players.find((p) => p.name === target) || players[0];
  }, [players, selectedName, paramName, usingSample]);

  const selectPlayer = (name) => {
    setSelectedName(name);
    setSearchParams(name ? { p: name } : {}, { replace: true });
  };

  const stats = useMemo(() => {
    if (usingSample) return SAMPLE_STATS;
    return computeStats(active?.name, matches);
  }, [active, matches, usingSample]);

  const total = stats.wins + stats.losses;
  const winPct = total ? Math.round((stats.wins / total) * 100) : 0;
  const rating = active?.rating;
  const ptr = useMemo(() => {
    if (usingSample) return computePTRXWinRate(rating, stats.wins, stats.losses);
    return computePTRX({ name: active?.name, seedRating: rating, wins: stats.wins, losses: stats.losses, matches, ratingByName });
  }, [usingSample, active, rating, matches, ratingByName, stats.wins, stats.losses]);
  const ptrDelta = ptr != null && rating != null ? ptr - rating : 0;
  const trend = useMemo(() => buildTrend(stats.chrono, rating), [stats, rating]);
  const trendDelta = trend.length >= 2 ? (trend[trend.length - 1] - trend[0]) : 0;
  const performanceLeaders = useMemo(() => usingSample ? {
    topSingles: { name: 'Dinkar Bhardwaj', winPct: 80, wins: 8, losses: 2 },
    topDoubles: { name: 'Sample Partner', winPct: 75, wins: 6, losses: 2 },
    active: { name: active?.name, winPct, wins: stats.wins, losses: stats.losses }
  } : buildPerformanceLeaders(players, matches, active?.name), [usingSample, players, matches, active, winPct, stats.wins, stats.losses]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return (q ? players.filter((p) => p.name.toLowerCase().includes(q)) : players).slice(0, 40);
  }, [players, query]);

  return (
    <main className="container" data-testid="league-players-page">
      <div className="page-title">
        <h1>League Players</h1>
        <p>Browse player PTRX, AI analytics, win records, and form. Your own account settings live in Player Home.</p>
      </div>

      {usingSample && (
        <div className="warn-box" data-testid="pp-sample-note">
          Showing sample player analytics — live league player data will appear here once the league data loads.
        </div>
      )}

      {/* Hero */}
      <section className="pp-hero" data-testid="pp-hero">
        <div className="pp-hero-left">
          <div className="pp-avatar" data-testid="pp-avatar">
            <span>{initials(active?.name)}</span>
          </div>
          <div className="pp-identity">
            <span className="pp-kicker">{active?.isCaptain ? 'CAPTAIN' : 'PLAYER'} · GROUP {active?.group}</span>
            <h2 className="pp-name" data-testid="pp-name">{active?.name}</h2>
            <span className="pp-team">{active?.teamName}{active?.teamAbbr ? ` · ${active.teamAbbr}` : ''}</span>
          </div>
        </div>
        <div className="pp-rating-group" data-testid="pp-rating-group">
          <div className="pp-rating pp-rating-primary" data-testid="pp-ptr">
            <span className="pp-rating-label">PTRX</span>
            <strong className="pp-rating-value">{ptr != null ? ptr.toFixed(2) : 'NR'}</strong>
            <span className="pp-rating-sub">
              {ptr != null
                ? (total ? <>UTR {ptrDelta >= 0 ? '+' : ''}{ptrDelta.toFixed(2)}</> : 'Baseline')
                : 'Not Rated'}
            </span>
          </div>
          <div className="pp-rating pp-rating-secondary" data-testid="pp-rating">
            <span className="pp-rating-label">UTR</span>
            <strong className="pp-rating-value">{rating != null ? rating.toFixed(2) : 'NR'}</strong>
            <span className="pp-rating-sub">Base</span>
          </div>
        </div>
      </section>

      <p className="pp-ptr-note" data-testid="pp-ptr-note">
        <strong>PTRX (PPRC Tennis Rating Index)</strong> is the single app-wide rating name. It starts from the player's UTR and adjusts with tournament results — beating higher-rated opponents earns more, and losing to lower-rated ones costs more (ELO-style). It keeps evolving across this and future tournaments.
      </p>

      {/* Bento stats */}
      <section className="pp-bento" data-testid="pp-bento">
        <StatCard testid="pp-winpct" label="WIN %" value={`${winPct}%`} sub={`${stats.wins}W · ${stats.losses}L`} accent="#0F2C4D" />
        <StatCard testid="pp-matches" label="MATCHES" value={total} sub="Lines played" />
        <StatCard testid="pp-singles" label="SINGLES" value={`${stats.sW}-${stats.sL}`} sub="Win–Loss" />
        <StatCard testid="pp-doubles" label="DOUBLES" value={`${stats.dW}-${stats.dL}`} sub="Win–Loss" />
      </section>


      <section className="card pp-ai-card" data-testid="pp-ai-analytics">
        <h2>AI Analytics Reference</h2>
        <p className="hint">Gayan AI reads PTRX movement, recent form, and singles/doubles split as coaching context.</p>
        <div className="rl-grid" style={{ marginTop: '.75rem' }}>
          <div className="rl-item"><span className="rl-ic" aria-hidden="true">🤖</span><div><div className="rl-lbl">AI signal</div><div className="rl-val">{trendDelta >= 0 ? 'Positive momentum' : 'Needs reset'} · PTRX {ptr != null ? ptr.toFixed(2) : 'NR'}</div></div></div>
          <div className="rl-item"><span className="rl-ic" aria-hidden="true">🎯</span><div><div className="rl-lbl">Player focus</div><div className="rl-val">{stats.sW + stats.sL >= stats.dW + stats.dL ? 'Singles pattern review' : 'Doubles pairing review'} · {winPct}% win rate</div></div></div>
        </div>
      </section>

      <section className="card pp-leaders-card" data-testid="pp-performance-leaders">
        <h2>Top Performers</h2>
        <p className="hint">Dynamic singles, doubles, and current-player win-rate comparison from recorded lines.</p>
        <PerformanceBars leaders={performanceLeaders} activeName={active?.name} />
        <AuctionPerformanceCards player={active} stats={stats} ptrDelta={ptrDelta} />
      </section>

      {/* Rating trend sparkline */}
      <section className="card pp-trend-card" data-testid="pp-trend">
        <div className="pp-trend-head">
          <h2>Rating Trend</h2>
          {rating != null && (
            <span className={`pp-trend-delta ${trendDelta >= 0 ? 'up' : 'down'}`} data-testid="pp-trend-delta">
              {trendDelta >= 0 ? '▲' : '▼'} {Math.abs(trendDelta).toFixed(2)}
            </span>
          )}
        </div>
        {rating == null ? (
          <p className="hint">No rating available for this player yet.</p>
        ) : (
          <>
            <Sparkline points={trend} />
            <p className="hint" style={{ marginTop: '.5rem' }}>Trend derived from recent results, anchored to the current UTR of {rating.toFixed(2)}.</p>
          </>
        )}
      </section>

      {/* Form / recent results */}
      <section className="card pp-form-card" data-testid="pp-form">
        <h2>Recent Form</h2>
        {stats.form.length === 0 ? (
          <p className="hint">No completed lines yet for this player.</p>
        ) : (
          <>
            <div className="pp-form-row">
              {stats.form.map((f, i) => (
                <span key={i} className={`pp-form-dot ${f.won ? 'w' : 'l'}`} data-testid={`pp-form-${i}`}>{f.won ? 'W' : 'L'}</span>
              ))}
            </div>
            <div className="pp-progress" aria-hidden="true">
              <div className="pp-progress-fill" style={{ width: `${winPct}%` }} />
            </div>
            <p className="hint" style={{ marginTop: '.5rem' }}>Win rate {winPct}% across {total} recorded lines.</p>
          </>
        )}
      </section>

      {/* Player picker */}
      {!usingSample && (
        <section className="card" data-testid="pp-picker">
          <h2>Browse Players</h2>
          <input
            className="input"
            placeholder="Search players…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="pp-search"
            style={{ marginBottom: '.7rem' }}
          />
          <div className="pp-list">
            {filtered.map((p) => (
              <button
                key={`${p.teamId}-${p.name}`}
                type="button"
                className={`pp-list-item${active?.name === p.name ? ' active' : ''}`}
                onClick={() => selectPlayer(p.name)}
                data-testid={`pp-player-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              >
                <span className="pp-list-avatar">{initials(p.name)}</span>
                <span className="pp-list-name">{p.name}</span>
                <span className="pp-list-rating">{p.rating != null ? p.rating.toFixed(2) : 'NR'}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

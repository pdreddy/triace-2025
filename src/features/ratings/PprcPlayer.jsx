import { useParams, Link } from 'react-router-dom';
import { useMemo } from 'react';
import { usePlayerList } from './usePlayerList.js';
import { usePprcProfile } from './usePprcProfile.js';
import { clubRanks, isVerified, playerBadges, courtsPlayed } from '@pprc/core/pprcBadges.js';
import { rankPlayers } from '@pprc/core/rankings.js';
import { EmptyState, VerifiedSeal, Stat } from '../../components/UI';
import { clubName, signed } from './format.js';
import { Icon } from '../../components/Icons';
import { formOf, trendOf, sparkPoints } from '@pprc/core/pprcProfile.js';
import { MatchRow } from './MatchRow.jsx';
import { Year } from './Year.jsx';

export function PprcPlayer() {
  const { playerId } = useParams();
  const state = usePprcProfile(playerId);
  const { list, loading, error } = usePlayerList();
  const ranks = useMemo(() => clubRanks(list, playerId), [list, playerId]);
  const overallRank = useMemo(() => {
    if (loading || error) return null;
    const all = rankPlayers(list);
    return { place: all.find((player) => player.id === playerId)?.rank ?? null, of: all.length };
  }, [list, playerId, loading, error]);
  if (state.loading)
    return (
      <div className="page-loading" aria-busy="true">
        <span className="spinner" /> Loading player…
      </div>
    );
  if (state.error)
    return (
      <section className="page">
        <EmptyState icon="user" title="Could not load this player.">
          {state.error}
        </EmptyState>
      </section>
    );
  if (!state.profile)
    return (
      <section className="page">
        <EmptyState icon="user" title="Player not found.">
          <Link className="secondary" to="/pprc">
            All PPRC players
          </Link>
        </EmptyState>
      </section>
    );
  const { info, rating, recent, years } = state.profile;
  // The latest ten are shown straight away; the years below hold only the older matches.
  const shown = new Set(recent.map((h) => `${h.matchId}|${h.court}|${h.ts}`));
  const recentByYear = recent.reduce(
    (o, h) => ({ ...o, [new Date(h.ts).getUTCFullYear()]: (o[new Date(h.ts).getUTCFullYear()] || 0) + 1 }),
    {},
  );
  const olderYears = Object.entries(years)
    .map(([year, total]) => ({ year: Number(year), count: total - (recentByYear[year] || 0) }))
    .filter((y) => y.count > 0)
    .sort((a, b) => b.year - a.year);
  const total = rating.wins + rating.losses;
  const verified = isVerified(rating),
    badges = playerBadges({ rating, info, recent, rank: ranks });
  const games = [...new Set(Object.values(years).length ? recent.map((h) => h.competition) : [])];
  return (
    <section className="page player-screen">
      <header className="team-hero">
        <div>
          <p className="eyebrow">
            PPRC player ·{' '}
            {Object.keys(info.clubs || {})
              .map(clubName)
              .join(' · ') || 'No club'}
          </p>
          <h1>
            {info.name}
            {verified && (
              <span
                className="verified-name"
                title={`PPRC verified: ${courtsPlayed(rating)} rated courts (more than 5)`}
              >
                <VerifiedSeal />{' '}
                <b className="verified-rating" title="PPRC singles and doubles">
                  S {rating.singles.toFixed(2)} · D {rating.doubles.toFixed(2)}
                </b>{' '}
                <span className="sr-only">PPRC verified</span>
              </span>
            )}
          </h1>
          <ul className="badge-row" aria-label="Badges" data-testid="pprc-badges">
            <li
              className={`badge ${verified ? 'verified' : 'nr'}`}
              title={verified ? 'More than 5 rated courts' : 'Not rated yet: 5 or fewer rated courts'}
            >
              {verified ? (
                <>
                  <VerifiedSeal /> Verified
                </>
              ) : (
                'NR · not rated yet'
              )}
            </li>
            {badges.map((b) => (
              <li key={b.key} className={`badge ${b.kind}${b.club ? ` club-${b.club}` : ''}`} title={b.title}>
                {b.icon && <Icon name={b.icon} size={14} />}
                {b.label}
              </li>
            ))}
          </ul>
          {info.needsFullName && <p className="small warn-text">Only a first name is known so far.</p>}
        </div>
      </header>
      <div className="rating-panel" data-testid="pprc-ratings">
        {['singles', 'doubles'].map((type) => (
          <div key={type} className="rating-card">
            <span className="rating-label">{type === 'singles' ? 'Singles' : 'Doubles'}</span>
            <b className="rating-value">{rating[type].toFixed(2)}</b>
            <small className="muted">
              UTR {rating.seed[type].toFixed(2)} · {signed(rating[type] - rating.seed[type])} since
            </small>
            <small>
              {rating.record[type].wins}–{rating.record[type].losses} · {rating.played[type]}{' '}
              {rating.played[type] === 1 ? 'court' : 'courts'}
            </small>
            <span
              className="reliability"
              role="img"
              aria-label={`${Math.round((rating.reliability?.[type] || 0) * 100)}% reliable`}
            >
              <i style={{ width: `${Math.round((rating.reliability?.[type] || 0) * 100)}%` }} />
            </span>
            <small className="muted">{Math.round((rating.reliability?.[type] || 0) * 100)}% reliable</small>
          </div>
        ))}
        <div className="rating-card overall">
          <span className="rating-label">Overall</span>
          <b className="rating-value">{rating.overall.toFixed(2)}</b>
          <small className="muted">average of singles and doubles</small>
          {overallRank?.place ? (
            <small>
              Rank <b>#{overallRank.place}</b> of {overallRank.of} verified
            </small>
          ) : (
            <small className="muted">
              {verified ? 'Ranking loading…' : 'Not ranked yet: needs more than 5 courts'}
            </small>
          )}
          {Object.entries(ranks).map(([club, place]) => (
            <small key={club}>
              {clubName(club)} <b>#{place}</b>
            </small>
          ))}
        </div>
      </div>
      {recent.length > 0 && (
        <div className="form-row" data-testid="pprc-form">
          <span className="rating-label">Recent form</span>
          <span className="form">
            {formOf(recent).map((r, i) => (
              <i key={i} className={r === 'W' ? 'win' : 'loss'}>
                {r}
              </i>
            ))}
          </span>
          {trendOf(recent).length > 1 && (
            <svg
              className="trend"
              viewBox="0 0 160 40"
              width="160"
              height="40"
              role="img"
              aria-label="Overall rating over the latest courts"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={sparkPoints(trendOf(recent))}
              />
            </svg>
          )}
          <span className="small muted">overall, latest {trendOf(recent).length} courts</span>
        </div>
      )}
      <div className="stat-row">
        <Stat value={`${rating.wins}–${rating.losses}`} label="Win–loss" tone="accent" />
        <Stat value={total ? `${Math.round((rating.wins / total) * 100)}%` : '—'} label="Win rate" />
      </div>
      <section className="tier-group">
        <div className="tier-head">
          <div>
            <h2>All matches</h2>
            <span>
              Latest 10 first{games.length ? ` (${games.join(', ')})` : ''}. Older matches are grouped by year;
              click a year to open it.
            </span>
          </div>
        </div>
        {!recent.length && <EmptyState icon="calendar" title="No matches yet." />}
        <ul className="history" data-testid="pprc-recent">
          {recent.map((h, i) => (
            <MatchRow key={`${h.matchId}-${h.court}-${i}`} h={h} />
          ))}
        </ul>
        {olderYears.length > 0 && (
          <div className="history-years">
            <h3>Earlier matches</h3>
            {olderYears.map((y) => (
              <Year key={y.year} id={playerId} year={y.year} count={y.count} skip={shown} />
            ))}
          </div>
        )}
      </section>
    </section>
  );
}

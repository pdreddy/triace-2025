import { useSearchParams, Link } from 'react-router-dom';
import { useTournament } from '../../hooks/useTournament';
import { useState } from 'react';
import { seasonTeams, seasonTiers, tierResult, seasonTable } from '../../data/seasons.js';
import { span } from './dates.js';
import { LeagueSeasonNav, teamName, StandingsTable, FixtureCard, Bracket } from '../../components/League';
import { Stat, tierTone, Message } from '../../components/UI';
import { SuperSix } from './SuperSix.jsx';
import { groupIds } from '@traice/core/leagueGroups.js';
import { Icon } from '../../components/Icons';
import { PublishedTable } from './PublishedTable.jsx';
import { ScoreEntry } from '../../components/ScoreEntry';

function SeasonDetail({ season }) {
  const [params, setParams] = useSearchParams();
  const { service, user } = useTournament();
  const [feedback, setFeedback] = useState(null);
  async function correct(tierId, fixture, entry) {
    await service.submitResult({ ...entry, seasonId: season.id, tierId, fixtureId: fixture.id });
    setFeedback(tierId);
  }
  const stage = season.legacy && params.get('stage') !== 'groups' ? 'super-six' : 'groups';
  const teams = seasonTeams(season),
    tiers = seasonTiers(season);
  const encounters = Object.values(season.fixtures || {})
    .flatMap((f) => Object.values(f || {}))
    .filter((f) => f.status === 'final').length;
  return (
    <section className="page history-screen">
      <header className="page-head with-actions">
        <div>
          <p className="eyebrow">{span(season)}</p>
          <h1>{season.name}</h1>
        </div>
        <Link className="secondary" to="/history">
          All seasons
        </Link>
      </header>
      <LeagueSeasonNav history />
      <div className="stat-row">
        <Stat value={teams.size} label="Teams" />
        <Stat value={tiers.length} label="Tiers" />
        <Stat value={encounters} label="Encounters played" />
        <Stat
          value={
            season.legacy
              ? season.championTiers.filter((t) => tierResult(season, t.id)).length
              : tiers.filter((t) => tierResult(season, t.id)).length
          }
          label="Champions"
          tone="accent"
        />
      </div>
      {season.legacy && (
        <nav className="subtabs" aria-label="Season stages">
          <button type="button" className={stage === 'super-six' ? 'active' : ''} onClick={() => setParams({})}>
            Super Six
          </button>
          <button
            type="button"
            className={stage === 'groups' ? 'active' : ''}
            onClick={() => setParams({ stage: 'groups' })}
          >
            Group stage
          </button>
        </nav>
      )}
      {stage === 'super-six' && <SuperSix season={season} teams={teams} />}
      {stage === 'groups' &&
        tiers.map((tier) => {
          const tierFixtures = season.fixtures?.[tier.id] || {},
            champ = tierResult(season, tier.id);
          const rows = season.legacy ? season.table[tier.id] : seasonTable(season, tier.id);
          const playoffs = Object.values(tierFixtures).filter((f) => f.stage);
          const group = !season.legacy && groupIds.includes(tier.id);
          const finals = group
            ? Object.values(tierFixtures)
                .filter((f) => f.status === 'final' && f.result)
                .sort((a, b) => a.round - b.round || a.id.localeCompare(b.id))
            : [];
          return (
            <section key={tier.id} className={`tier-group ${tierTone(tier.id)}`}>
              <div className="tier-head">
                <div>
                  <h2>{tier.name}</h2>
                  <span>{rows.length} teams</span>
                </div>
              </div>
              {champ && (
                <p className="champion-banner">
                  <Icon name="trophy" size={22} />
                  <span>Champions</span>
                  <b>{teamName(teams.get(champ.winner))}</b>
                  <em>Runners-up: {teamName(teams.get(champ.runnerUp))}</em>
                </p>
              )}
              {rows.length > 0 &&
                (season.legacy ? (
                  <PublishedTable rows={rows} teams={teams} />
                ) : (
                  <StandingsTable rows={rows} rules={season.leagueRules} group={group} archived />
                ))}
              {finals.length > 0 && (
                <details className="card">
                  <summary>{tier.name} results</summary>
                  {user?.admin && (
                    <>
                      <h3>Correct a score</h3>
                      {feedback === tier.id && <Message>Archived result saved.</Message>}
                      <ScoreEntry
                        fixtures={finals}
                        teams={teams}
                        admin
                        onSubmit={(fixture, entry) => correct(tier.id, fixture, entry)}
                      />
                    </>
                  )}
                  <div className="fixture-list">
                    {finals.map((fixture) => (
                      <FixtureCard key={fixture.id} fixture={fixture} teams={teams} archived />
                    ))}
                  </div>
                </details>
              )}
              {playoffs.length > 0 && (
                <>
                  <h3 className="round-title">Playoffs</h3>
                  <Bracket fixtures={playoffs} teams={teams} archived />
                </>
              )}
            </section>
          );
        })}
    </section>
  );
}

export { SeasonDetail };

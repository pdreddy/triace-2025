import { seasonList, seasonTeams, championTiers, tierResult } from '../../data/seasons.js';
import { LeagueSeasonNav, teamName } from '../../components/League';
import { EmptyState, tierTone } from '../../components/UI';
import { Link } from 'react-router-dom';
import { span } from './dates.js';
import { Icon } from '../../components/Icons';

function SeasonList({ data }) {
  const seasons = seasonList(data);
  return (
    <section className="page history-screen">
      <header className="page-head">
        <p className="eyebrow">{data?.season?.name ? `Now playing · ${data.season.name}` : 'Season history'}</p>
        <h1>
          Past <em>seasons.</em>
        </h1>
        <p>Every closed season keeps its final standings, playoffs and champions.</p>
      </header>
      <LeagueSeasonNav history />
      {!seasons.length && (
        <EmptyState icon="trophy" title="No past seasons yet.">
          When the admin closes a season, it appears here with its champions and final tables.
        </EmptyState>
      )}
      <div className="season-list">
        {seasons.map((season) => {
          const teams = seasonTeams(season),
            tiers = championTiers(season);
          return (
            <Link key={season.id} className="season-tile" to={`/history/${season.id}`}>
              <div className="season-tile-top">
                <h2>{season.name}</h2>
                <span className="muted">{span(season)}</span>
              </div>
              <ul className="champions">
                {tiers.map((t) => {
                  const champ = tierResult(season, t.id);
                  return (
                    <li key={t.id} className={tierTone(t.id)}>
                      <Icon name="trophy" size={18} />
                      <span>{t.name}</span>
                      <b>{champ ? teamName(teams.get(champ.winner)) : 'No champion recorded'}</b>
                    </li>
                  );
                })}
              </ul>
              <span className="text-link">
                {teams.size} teams · view season <Icon name="arrow" size={14} />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export { SeasonList };

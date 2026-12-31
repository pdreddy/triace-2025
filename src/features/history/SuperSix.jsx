import { WinnerCard } from '../../components/Winners';
import { tierResult } from '../../data/seasons.js';
import { teamName } from '../../components/League';
import { Names } from './Members.jsx';
import { tierTone } from '../../components/UI';

// Season 1's Super Six: the top six teams of each tier play a three-week round robin.
function SuperSix({ season, teams }) {
  const { tiers, weeks, scoring } = season.superSix,
    tierIds = Object.keys(tiers);
  const squad = (id) => teams.get(id)?.superSixMembers || teams.get(id)?.members || '';
  return (
    <div className="super-six">
      <div className="podiums">
        {tierIds.map((id) => (
          <WinnerCard
            key={id}
            tier={{ id, name: tiers[id].name }}
            result={tierResult(season, id)}
            teams={teams}
            members={(team) =>
              (team?.superSixMembers || team?.members || '')
                .split('/')
                .map((n) => n.trim())
                .join(' · ')
            }
            empty="To be announced."
          >
            <ul className="six-teams">
              {tiers[id].teams.map((t) => (
                <li key={t}>
                  <b>{teamName(teams.get(t))}</b>{' '}
                  <small>
                    <Names text={squad(t)} teamId={t} />
                  </small>
                </li>
              ))}
            </ul>
          </WinnerCard>
        ))}
      </div>
      <section className="scoring-card">
        <h3 className="round-title">Scoring system &amp; ranking</h3>
        <div className="scoring-grid">
          <div>
            <b>1 · Match result points</b>
            <ul>
              {scoring.matchPoints.map(([k, v]) => (
                <li key={k}>
                  {k} <i>{v}</i>
                </li>
              ))}
            </ul>
            <small>{scoring.note}</small>
          </div>
          <div>
            <b>2 · Game difference</b>
            <ul>
              <li>Base: game margin (8–1 = +7)</li>
              <li>Bonus: D1/D2 straight (2–0) = +5</li>
              <li>D3: no bonus</li>
            </ul>
          </div>
          <div>
            <b>3 · Singles game diff</b>
            <ul>
              <li>Count S1 + S2 games</li>
              <li>Used only if tied</li>
            </ul>
            <small>Then head-to-head.</small>
          </div>
        </div>
      </section>
      <h3 className="round-title">Schedule</h3>
      {weeks.map((week) => (
        <section key={week.label} className="six-week">
          <h4>
            {week.date} — {week.label}
          </h4>
          <div className="six-week-tiers">
            {tierIds.map((id) => (
              <div key={id} className={`six-card ${tierTone(id)}`}>
                <h5>{tiers[id].name}</h5>
                <ul>
                  {week.matches[id].map((m) => (
                    <li key={m.home + m.away}>
                      <span>
                        <Names text={squad(m.home)} teamId={m.home} />
                      </span>
                      <i>vs</i>
                      <span>
                        <Names text={squad(m.away)} teamId={m.away} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export { SuperSix };

import { leagueGroups } from '../../functions/lib/leagueGroups.js';

export function LeagueGroups() {
  return (
    <div className="group-standings">
      {leagueGroups.map(({ name, teams }) => (
        <section key={name} className="round">
          <h2 className="round-title">{name}</h2>
          <div className="table-wrap">
            <table className="standings" aria-label={name}>
              <thead><tr><th scope="col">Captain</th></tr></thead>
              <tbody>
                {teams.map(([captain]) => <tr key={captain}><td>{captain}</td></tr>)}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

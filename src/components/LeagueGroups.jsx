import { groupIds, groupRoster, leagueGroups } from '../../functions/lib/leagueGroups.js';
import { groupTeamCode } from './leagueTeams';

export function LeagueGroups({ teams }) {
  return (
    <div className="group-standings">
      {groupIds.map((id, index) => (
        <section key={id} className="round">
          <h2 className="round-title">{leagueGroups[index].name}</h2>
          <div className="table-wrap">
            <table className="standings group-table" aria-label={leagueGroups[index].name}>
              <thead><tr><th scope="col">Team</th><th scope="col">Players</th></tr></thead>
              <tbody>
                {groupRoster(id).map(({ teamId }) => {
                  const team = teams.get(teamId);
                  return <tr key={teamId}>
                    <td><b>{groupTeamCode(team)}</b></td>
                    <td className="group-roster-names">
                      <b>{team.name}</b>
                      {team.ace1Name && <span>{team.ace1Name}</span>}
                      {team.ace2Name && <span>{team.ace2Name}</span>}
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

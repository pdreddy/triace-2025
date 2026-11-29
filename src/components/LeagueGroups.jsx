import { groupIds, groupRoster, leagueGroups } from '../../functions/lib/leagueGroups.js';
import { groupTeamCode } from './leagueTeams';

export function GroupPlayerNames({ team, captain = <strong>{team.name}</strong>, stacked = false }) {
  return (
    <span className={stacked ? 'group-player-names stacked' : 'group-player-names'}>
      {captain}
      {[team.ace1Name, team.ace2Name].filter(Boolean).map((name, index) => (
        <span className="group-ace-name" key={index}>{name}</span>
      ))}
    </span>
  );
}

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
                    <td className="group-roster-names"><GroupPlayerNames team={team} stacked /></td>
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

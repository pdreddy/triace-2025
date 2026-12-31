import { groupIds, groupRoster, leagueGroups } from '../../functions/lib/leagueGroups.js';
import { groupTeamCode } from './leagueTeams';
import { PprcBadge } from './UI';

// The captain and both aces, each with their PPRC rating: the verified seal with singles and doubles once they have more than 5 rated courts, otherwise NR.
export function GroupPlayerNames({ team, captain = <strong>{team.name}</strong>, stacked = false }) {
  const aces = [['ace1', team.ace1Name], ['ace2', team.ace2Name]].filter(([, name]) => name);
  return (
    <span className={stacked ? 'group-player-names stacked' : 'group-player-names'}>
      <span className="group-captain-name">{captain}<PprcBadge info={team.pprc?.captain} /></span>
      {aces.map(([role, name]) => (
        <span className="group-ace-name" key={role}>{name}<PprcBadge info={team.pprc?.[role]} /></span>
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

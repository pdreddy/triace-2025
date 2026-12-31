import { useTournament, useMyTeams } from '../hooks/useTournament';
import { groupIds, groupTeamIndex, groupRoster } from '@traice/core/leagueGroups.js';
import { groupTeamCode } from '../components/leagueTeams';

export const groupLetter = id => id.replace('group-', '').toUpperCase();

// Both groups' fixtures and teams, and which of them belong to the signed-in captain (shared by the Schedule and Enter score pages).
export function useGroups() {
  const { data, service, user } = useTournament(), myTeams = useMyTeams();
  const teams = groupTeamIndex(data), admin = !!user?.admin;
  const mine = id => { const registration = teams.get(id)?.registrationId; return !!user?.captain && !!registration && Object.hasOwn(myTeams, registration); };
  const fixtures = Object.fromEntries(groupIds.map(id => [id,
    Object.values(data?.fixtures?.[id] || {}).filter(f => f.home && f.away).sort((a, b) => a.round - b.round || a.id.localeCompare(b.id))
  ]));
  const code = id => (teams.get(id) ? groupTeamCode(teams.get(id)) : id);
  const roster = id => groupRoster(id).map(t => teams.get(t.teamId) || t);
  async function submit(fixture, entry) { await service.submitResult({ ...entry, tierId: fixture.tierId, fixtureId: fixture.id }); }
  return { data, user, admin, teams, mine, fixtures, code, roster, submit, ready: !!data };
}

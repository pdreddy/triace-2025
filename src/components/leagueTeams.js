import { ROLE_LABELS } from '../../functions/lib/league.js';

export const teamName = team => (team ? team.name || `${team.captainFirstName}’s team` : 'To be decided');
// Every public team across all tiers, by ID (a team listed in two tiers appears once).
export const teamIndex = data => new Map(Object.values(data?.tiers || {}).flatMap(tier => Object.values(tier.teams || {})).map(t => [t.teamId, t]));
export function playerName(team, role) {
  if (!team) return ROLE_LABELS[role];
  if (role === 'captain') return team.captainFirstName;
  return team[`${role}Name`] || `${ROLE_LABELS[role]} (masked)`;
}

export function groupTeamCode(team) {
  return team.teamId.replace(/^group-([ab])-/, '$1').toUpperCase();
}

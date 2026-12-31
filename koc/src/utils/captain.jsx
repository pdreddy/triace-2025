// Resolve the captain team for a signed-in player account.
//
// Two sources, in priority order:
//   1. Explicit admin assignment cached on the master record (captainTeamId).
//   2. Derivation from the roster — the account's linked KOC identity occupies
//      a captain slot (roster slot 0 or an explicit isCaptain flag) on a team.
//
// Keeping both means admin-assigned captains and self-service (roster-derived)
// captains both resolve, without any new data setup.

function norm(value) {
  return String(value || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

// The team where `name` sits in a captain slot, or null.
export function findCaptainTeamByName(teams, name) {
  const target = norm(name);
  if (!target) return null;
  for (const team of Object.values(teams || {})) {
    const players = team?.players || [];
    const isCaptainMatch = players.some((p, i) => {
      const pName = typeof p === 'string' ? p : p?.name;
      const isCaptain = i === 0 || (p && p.isCaptain);
      return isCaptain && norm(pName) === target;
    });
    if (isCaptainMatch) return team;
  }
  return null;
}

// Resolve a { id, name, abbreviation } team for the given account, or null.
export function resolveCaptainTeam({ masterUser, player, teams }) {
  if (!teams) return null;

  // 1. Explicit assignment wins while it still points at a real team.
  const assignedId = masterUser?.captainTeamId;
  if (assignedId && teams[assignedId]) return teams[assignedId];

  // 2. Derive from the roster using the account's known identities.
  const candidateNames = [
    player?.linkedRoster?.name,
    player?.fullName,
    masterUser?.fullName,
    masterUser?.displayName
  ];
  for (const candidate of candidateNames) {
    const team = findCaptainTeamByName(teams, candidate);
    if (team) return team;
  }
  return null;
}

export function standings({ teams, matches }) {
  const rows = new Map();
  function row(name) {
    if (!rows.has(name)) rows.set(name, { name, played: 0, wins: 0, difference: 0 });
    return rows.get(name);
  }
  teams.forEach((team) => row(team.name));
  for (const match of matches) {
    const home = row(match.home_name),
      away = row(match.away_name);
    home.played++;
    away.played++;
    const margin = match.home - match.away;
    home.difference += margin;
    away.difference -= margin;
    if (margin > 0) home.wins++;
    if (margin < 0) away.wins++;
  }
  return [...rows.values()].sort(
    (a, b) => b.wins - a.wins || b.difference - a.difference || a.name.localeCompare(b.name),
  );
}

export function seasonsOf({ seasons, archive }) {
  const past = new Map();
  for (const match of archive) {
    if (!past.has(match.id))
      past.set(match.id, { id: match.id, name: match.label, archived: true, teams: [], matches: [] });
    if (match.match_id && match.home + match.away > 0)
      past.get(match.id).matches.push({ ...match, id: match.match_id });
  }
  return [...seasons, ...past.values()];
}

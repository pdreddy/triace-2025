// How each player and each pair of teams has done.
import { names, resolvePlayer, teamId, teamIds } from "./teams.js";

const blank = () => ({ won: 0, lost: 0, games: 0 });
const add = (a, b) => ({
  won: a.won + b.won, lost: a.lost + b.lost, games: a.games + b.games,
});
// matches may mix round-robin and playoff results. games is the difference
// between games won and lost. Deciding tiebreaks count as no games.
export function playerStats(matches) {
  const players = new Map(
    teamIds.flatMap((team) =>
      names(team).map((name) => [
        team + name,
        { name, team, singles: blank(), doubles: blank() },
      ]),
    ),
  );
  for (const m of matches)
    for (const line of m.lines ?? [])
      for (const side of [1, 2]) {
        const team = teamId([m.t1, m.t2][side - 1]);
        for (const typed of new Set(line.players?.["team" + side] ?? [])) {
          const record = players.get(team + resolvePlayer(team, typed))?.[line.type];
          if (!record || !line.winnerTeamNum) continue;
          record[line.winnerTeamNum === side ? "won" : "lost"]++;
          const diff = (line.g1 || 0) - (line.g2 || 0);
          record.games += side === 1 ? diff : -diff;
        }
      }
  return [...players.values()].map((p) => ({ ...p, all: add(p.singles, p.doubles) }));
}
// kind is all, singles or doubles. Order: wins minus losses, games, wins, name.
// Players without a court of that kind come last and have no place.
export function rankPlayers(players, kind) {
  const played = ({ won, lost }) => won + lost;
  const rows = players.map((p) => ({ ...p, ...p[kind], played: played(p[kind]) }));
  rows.sort(
    (a, b) =>
      !!b.played - !!a.played ||
      b.won - b.lost - (a.won - a.lost) ||
      b.games - a.games ||
      b.won - a.won ||
      a.name.localeCompare(b.name),
  );
  return rows.map((r, i) => ({
    ...r,
    place: r.played ? i + 1 : null,
    percent: r.played ? Math.round((r.won / r.played) * 100) : null,
  }));
}
// Rows of cells for one group, each seen from the row's team. matches are the
// season view's fixtures, whose score is in home and away order.
export function teamGrid(matches, group) {
  const ids = teamIds.filter((id) => id[0] === group);
  return ids.map((row) => ({
    team: row,
    cells: ids.map((other) => {
      if (row === other) return { team: other, self: true };
      const m = matches.find((f) => [row, other].every((id) => [f.home, f.away].includes(id)));
      const score = m.score && (m.home === row ? m.score : [...m.score].reverse());
      return { team: other, round: m.round, score: score || null };
    }),
  }));
}

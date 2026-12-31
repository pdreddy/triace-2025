// Turns one season read (GET /api/season) into everything the pages show.
import { fixtures } from "./schedule.js";
import { groups } from "./teams.js";
import { courtsWon, resultFor, resultList } from "./results.js";
import { standings } from "./standings.js";
import { singlesDays } from "./singles.js";
import { playoffSeeds, playoffState, slots, stageName } from "./playoffs.js";

export function summarize(season) {
  const results = resultList(season.results);
  const matches = fixtures.map((fixture) => {
    const result = resultFor(results, fixture.home, fixture.away);
    // Courts won, in home and away order.
    let score = result && courtsWon(result);
    if (score && result.t1 !== "Team " + fixture.home) score = score.reverse();
    const marked = !result && !!season.completed[fixture.id];
    return { ...fixture, result, score, marked, done: !!result || marked };
  });
  const seeds = playoffSeeds(results);
  const playoffResults = resultList(season.playoffs)
    .filter((r) => slots.includes(r.id))
    .map((r) => ({ ...r, stage: stageName(r.id) }));
  // Matches saved together share a time, so the later round comes first.
  const round = (r) =>
    r.stage ? 10 + slots.indexOf(r.id) : matches.find((m) => m.result?.id === r.id)?.round ?? 0;
  return {
    results,
    matches,
    seeds,
    tables: Object.fromEntries(groups.map((g) => [g, standings(results, g)])),
    singles: singlesDays(results),
    bracket: playoffState(season.playoffs, seeds),
    // Every result, newest first. round is 10 or more for playoffs.
    latest: [...playoffResults, ...results]
      .map((r) => ({ ...r, round: round(r) }))
      .sort((a, b) => b.ts - a.ts || b.round - a.round),
    teams: season.teams,
    raw: season,
  };
}
// A team's fixtures in round order.
export const teamMatches = (matches, id) =>
  matches.filter((m) => m.home === id || m.away === id);

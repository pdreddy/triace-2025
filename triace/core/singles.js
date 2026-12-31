// Counts singles days, which decide playoff eligibility.
import { names, resolvePlayer, teamIds } from "./teams.js";
import { fixtures } from "./schedule.js";

// Every player needs singles on 30% of the scheduled match days, rounded down.
export const singlesNeeded = (days) => Math.floor((days * 3) / 10);

const matchDays = (id) =>
  fixtures.filter((m) => m.home === id || m.away === id).length;

// Counts match days, so two singles in one match count once.
export function singlesDays(matches) {
  return teamIds.map((id) => {
    const played = matches.filter((m) =>
      [m.t1, m.t2].includes("Team " + id),
    );
    const days = Object.fromEntries(names(id).map((n) => [n, 0]));
    for (const m of played) {
      const side = m.t1 === "Team " + id ? "team1" : "team2";
      const singles = (m.lines || [])
        .filter((l) => l?.type === "singles")
        .flatMap((l) => l.players?.[side] || [])
        .map((n) => resolvePlayer(id, n));
      for (const name of new Set(singles)) if (name) days[name]++;
    }
    const total = matchDays(id);
    const needed = singlesNeeded(total);
    const left = Math.max(0, total - played.length);
    const missing = Object.values(days).reduce(
      (n, d) => n + Math.max(0, needed - d),
      0,
    );
    // Each remaining match has one singles, so it can fill one missing day.
    const status = !missing
      ? "done"
      : missing > left
        ? "short"
        : missing === left
          ? "tight"
          : "open";
    return { id, days, needed, left, missing, status };
  });
}

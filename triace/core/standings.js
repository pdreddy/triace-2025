// Group ranking. Order: points, game difference, singles games, head to head.
import { groupTeams, teamId, teamName } from "./teams.js";

function computeStandings(matches, teamNames) {
  const teamSet = new Set(teamNames);
  const stats = {};
  teamNames.forEach(
    (n) =>
      (stats[n] = {
        team: n,
        matches: 0,
        wins: 0,
        losses: 0,
        points: 0,
        gameDiff: 0,
        singlesGameDiff: 0,
      }),
  );

  function getCourtWins(m) {
    let courts1 = 0,
      courts2 = 0;
    if (Array.isArray(m.lines) && m.lines.length) {
      m.lines.forEach((line) => {
        if (line.winnerTeamNum === 1) courts1++;
        else if (line.winnerTeamNum === 2) courts2++;
      });
    } else if (m.win === m.t1) {
      courts1 = 2;
      courts2 = 1;
    } else if (m.win === m.t2) {
      courts1 = 1;
      courts2 = 2;
    }
    return { courts1, courts2 };
  }

  function getMatchPointDelta(m) {
    const { courts1, courts2 } = getCourtWins(m);
    const margin = Math.abs(courts1 - courts2);
    if (!margin) return { p1: 0, p2: 0 };
    return courts1 > courts2
      ? { p1: margin, p2: -margin }
      : { p1: -margin, p2: margin };
  }

  function getDoublesBonus(m) {
    let b1 = 0,
      b2 = 0;
    if (!Array.isArray(m.lines)) return { b1, b2 };
    m.lines.forEach((line) => {
      if (line.type !== "doubles") return;
      if (Array.isArray(line.sets) && line.sets.length === 2) {
        if (line.winnerTeamNum === 1) {
          b1 += 5;
          b2 -= 5;
        } else if (line.winnerTeamNum === 2) {
          b1 -= 5;
          b2 += 5;
        }
      }
    });
    return { b1, b2 };
  }

  for (const m of matches) {
    if (!stats[m.t1] || !stats[m.t2]) continue;
    stats[m.t1].matches++;
    stats[m.t2].matches++;

    const mp = getMatchPointDelta(m);
    stats[m.t1].points += mp.p1;
    stats[m.t2].points += mp.p2;
    if (mp.p1 > mp.p2) {
      stats[m.t1].wins++;
      stats[m.t2].losses++;
    } else if (mp.p2 > mp.p1) {
      stats[m.t2].wins++;
      stats[m.t1].losses++;
    }

    const baseGameDiff = (m.g1 || 0) - (m.g2 || 0);
    const doublesBonus = getDoublesBonus(m);
    stats[m.t1].gameDiff += baseGameDiff + doublesBonus.b1;
    stats[m.t2].gameDiff -= baseGameDiff - doublesBonus.b2;

    if (Array.isArray(m.lines)) {
      m.lines.forEach((line) => {
        if (line.type !== "singles") return;
        stats[m.t1].singlesGameDiff += (line.g1 || 0) - (line.g2 || 0);
        stats[m.t2].singlesGameDiff += (line.g2 || 0) - (line.g1 || 0);
      });
    }
  }

  function headToHeadDelta(teamA, teamB) {
    let delta = 0;
    for (const m of matches) {
      if (!teamSet.has(m.t1) || !teamSet.has(m.t2)) continue;
      const isPair =
        (m.t1 === teamA && m.t2 === teamB) ||
        (m.t1 === teamB && m.t2 === teamA);
      if (!isPair) continue;
      const mp = getMatchPointDelta(m);
      delta += m.t1 === teamA ? mp.p1 - mp.p2 : mp.p2 - mp.p1;
    }
    return delta;
  }

  return Object.values(stats).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.gameDiff !== a.gameDiff) return b.gameDiff - a.gameDiff;
    if (b.singlesGameDiff !== a.singlesGameDiff)
      return b.singlesGameDiff - a.singlesGameDiff;
    const h2h = headToHeadDelta(a.team, b.team);
    if (h2h !== 0) return h2h > 0 ? -1 : 1;
    return a.team.localeCompare(b.team);
  });
}

// Rows in ranking order, with plain team ids.
export const standings = (results, group) =>
  computeStandings(results, groupTeams(group).map(teamName)).map((row) => ({
    ...row,
    team: teamId(row.team),
  }));

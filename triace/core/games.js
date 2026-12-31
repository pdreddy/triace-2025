// A deciding 10-point tiebreak, saved as 1-0(10-7) or 10-7, counts as no games.
const isDecider = (set, i) => {
  const high = Math.max(set.team1, set.team2);
  return i === 2 && (high === 1 || high >= 10);
};
export function setGames(sets) {
  const played = sets.filter((s, i) => !isDecider(s, i));
  return {
    g1: played.reduce((n, s) => n + s.team1, 0),
    g2: played.reduce((n, s) => n + s.team2, 0),
  };
}
// Corrects results saved while the tiebreak still counted. Saved data is unchanged.
export function countedGames(match) {
  if (!Array.isArray(match.lines)) return match;
  let { g1, g2 } = match;
  const lines = match.lines.map((line) => {
    if (line?.type !== "doubles" || !line.sets?.some(isDecider)) return line;
    const games = setGames(line.sets);
    g1 -= line.g1 - games.g1;
    g2 -= line.g2 - games.g2;
    return { ...line, ...games };
  });
  return { ...match, g1, g2, lines };
}

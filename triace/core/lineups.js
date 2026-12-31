// Who may play which court in a round-robin match.
import { names, resolvePlayer } from "./teams.js";

export function validateLine(line, ids) {
  const count = line.type === "singles" ? 1 : line.type === "doubles" ? 2 : 0;
  if (!count) throw Error("Unknown court type");
  const players = {};
  for (const [index, id] of ids.entries()) {
    const field = "team" + (index + 1);
    const values = line.players?.[field];
    if (!Array.isArray(values) || values.length !== count)
      throw Error(
        id +
          " needs " +
          count +
          " player" +
          (count === 1 ? "" : "s") +
          " for " +
          line.type +
          ".",
      );
    const full = values.map((v) => resolvePlayer(id, v));
    if (full.includes(null))
      throw Error(
        "Check " + id + " names. Choose from " + names(id).join(", ") + ".",
      );
    if (new Set(full).size !== count)
      throw Error("Select two different players for " + id + ".");
    players[field] = full;
  }
  return { ...line, players };
}
// Round robin: D1 any pair, D2 a different pair, S1 the player who sat out D2.
// Expects lines whose names are already resolved by validateLine.
export function lineupErrors(lines, ids) {
  const courts = Object.fromEntries(lines.map((l) => [l.label, l]));
  if (
    lines.length !== 3 ||
    courts.D1?.type !== "doubles" ||
    courts.D2?.type !== "doubles" ||
    courts.S1?.type !== "singles"
  )
    return ["Enter D1, D2 and S1 once each. A match is two doubles and one singles."];
  const errs = [],
    swapped = [];
  for (const [i, id] of ids.entries()) {
    const [d1, d2, [single]] = ["D1", "D2", "S1"].map(
      (label) => courts[label].players["team" + (i + 1)],
    );
    const rested = names(id).find((n) => !d2.includes(n));
    if (d2.every((n) => d1.includes(n)))
      errs.push(id + " used the same pair in D1 and D2. Change one D2 player.");
    else if (single !== rested) {
      if (!d1.includes(single)) swapped.push(id);
      errs.push(
        id + " singles must be " + rested + ", who sat out D2, not " + single + ".",
      );
    }
  }
  if (swapped.length === ids.length)
    return ["D1 and D2 look swapped. Exchange the D1 and D2 labels."];
  return errs;
}

// The singles player sat out D2, so that player and one D1 partner set all courts.
export function roundRobinLineup(id, single, partner) {
  return {
    D1: [single, partner],
    D2: names(id).filter((n) => n !== single),
    S1: [single],
  };
}

// Seeds, brackets and best-of-five results.
import { names, resolvePlayer, teamId } from "./teams.js";
import { court } from "./scorecard.js";
import { singlesDays } from "./singles.js";
import { standings } from "./standings.js";

// The top six eligible teams of each group, in finishing order.
export function playoffSeeds(matches) {
  const singles = singlesDays(matches);
  const group = (letter) => {
    const own = singles.filter((t) => t.id[0] === letter);
    const started = matches.some((m) => m.t1.startsWith("Team " + letter));
    // Without results the order would only be alphabetical.
    if (!started) return { teams: [], skipped: [], complete: false };
    const ranked = standings(matches, letter).map((r) => r.team);
    const out = own.filter((t) => t.status === "short").map((t) => t.id);
    const teams = ranked.filter((id) => !out.includes(id)).slice(0, 6);
    const last = ranked.indexOf(teams.at(-1));
    return {
      teams,
      // Only teams that would otherwise have had a place.
      skipped: ranked.filter((id, i) => out.includes(id) && i < Math.max(6, last)),
      complete: own.every((t) => t.left === 0),
    };
  };
  return { A: group("A"), B: group("B") };
}

export const tiers = {
  goat: { name: "GOAT", first: 1 },
  aces: { name: "Rising Aces", first: 4 },
};
const stages = {
  m1: "Match 1",
  m2: "Match 2",
  s1: "Semifinal 1",
  s2: "Semifinal 2",
  f: "Final",
};
const next = { m1: "s1", m2: "s2", s1: "f", s2: "f" };
export const slots = Object.keys(tiers).flatMap((tier) =>
  Object.keys(stages).map((stage) => tier + "-" + stage),
);
export const stageName = (slot) => {
  const [tier, stage] = slot.split("-");
  return tiers[tier].name + " · " + stages[stage];
};
export const courts = ["D1", "S1", "D2", "S2", "D3"];

// Seeds come from the first saved result, so later corrections cannot move
// teams once the playoffs have started.
export function playoffState(records, projected) {
  const saved = Object.fromEntries(
    slots.filter((s) => records?.[s]?.win).map((s) => [s, records[s]]),
  );
  const locked = Object.values(saved).find((r) => r.seeds)?.seeds;
  const seed = (group, place) =>
    (locked?.[group] ?? projected?.[group].teams)?.[place - 1];
  const teams = {};
  for (const [tier, { first }] of Object.entries(tiers)) {
    const winner = (stage) => saved[tier + "-" + stage]?.win.slice(5);
    teams[tier + "-m1"] = [seed("A", first + 2), seed("B", first + 1)];
    teams[tier + "-m2"] = [seed("A", first + 1), seed("B", first + 2)];
    teams[tier + "-s1"] = [seed("A", first), winner("m1")];
    teams[tier + "-s2"] = [seed("B", first), winner("m2")];
    teams[tier + "-f"] = [winner("s1"), winner("s2")];
  }
  return { saved, locked: !!locked, teams };
}

// S1 sat out D1 and S2 sat out D2, so the two singles players set every court.
export function lineup(id, [first, second]) {
  const without = (name) => names(id).filter((n) => n !== name);
  return {
    D1: without(first),
    S1: [first],
    D2: without(second),
    S2: [second],
    D3: [first, second],
  };
}

// Doubles 3 is a single 10-point tiebreak, entered as 10-7.
function lastCourt(sides, score) {
  const match = score.replace(/\s/g, "").match(/^(\d{1,2})-(\d{1,2})$/);
  const [a, b] = match ? match.slice(1).map(Number) : [];
  const low = Math.min(a, b);
  if (!match || Math.max(a, b) !== Math.max(10, low + 2))
    throw Error("Enter one tiebreak to 10, won by two, such as 10-7.");
  return {
    label: "D3",
    type: "doubles",
    players: { team1: sides[0], team2: sides[1] },
    sets: [{ set: 1, team1: a, team2: b }],
    g1: 0, // Tiebreak points never count as games.
    g2: 0,
    sets1: a > b ? 1 : 0,
    sets2: a > b ? 0 : 1,
    winnerTeamNum: a > b ? 1 : 2,
  };
}

// singles holds [S1, S2] for each team. scores follow the playing order.
export function readPlayoff(ids, singles, scores) {
  const errs = [],
    lines = [],
    wins = [0, 0];
  const chosen = ids.map((id, i) =>
    [0, 1].map((n) => resolvePlayer(id, singles?.[i]?.[n])),
  );
  chosen.forEach((pair, i) => {
    if (pair.includes(null) || pair[0] === pair[1])
      errs.push("Choose two different singles players for " + ids[i] + ".");
  });
  if (errs.length) return { errs, lines, wins };
  const sides = ids.map((id, i) => lineup(id, chosen[i]));
  for (const [i, label] of courts.entries()) {
    const text = String(scores?.[i] ?? "").trim();
    const decided = wins.includes(3);
    if (decided && !text) break;
    if (decided) {
      errs.push(label + " · Leave empty. A team already has 3 wins.");
      break;
    }
    if (!text) {
      errs.push("Enter the " + label + " score.");
      break;
    }
    const players = sides.map((s) => s[label]);
    try {
      const line =
        label === "D3"
          ? lastCourt(players, text)
          : court({ label, sides: players, score: text }, ids);
      lines.push(line);
      wins[line.winnerTeamNum - 1]++;
    } catch (e) {
      errs.push(label + " · " + e.message);
      break;
    }
  }
  return { errs, lines, wins };
}

// The part of a saved record that follows from the players and scores.
function playoffScore(ids, singles, scores) {
  const { errs, lines, wins } = readPlayoff(ids, singles, scores);
  if (errs.length) throw Error(errs.join(" "));
  const sum = (k) => lines.reduce((n, line) => n + line[k], 0);
  return {
    win: "Team " + ids[wins[0] === 3 ? 0 : 1],
    s1: sum("sets1"),
    s2: sum("sets2"),
    g1: sum("g1"),
    g2: sum("g2"),
    lines,
  };
}
// Returns the new playoff table or explains why the result is refused.
export function savePlayoff(records, input, role, projected) {
  const existing = records ?? {};
  const { slot, singles, scores } = input;
  if (!slots.includes(slot)) throw Error("Unknown playoff match.");
  if (existing[slot])
    throw Error("This match is already saved. An admin can delete it first.");
  const { locked, teams } = playoffState(existing, projected);
  if (!locked && !(projected.A.complete && projected.B.complete) && role !== "ADMIN")
    throw Error(
      "Round robin is not finished. Only an admin can start the playoffs.",
    );
  const ids = teams[slot];
  if (!ids[0] || !ids[1]) throw Error("Both teams are not decided yet.");
  if (role !== "ADMIN" && !ids.includes(role))
    throw Object.assign(Error("Not allowed for team " + role + "."), {
      status: 403,
    });
  if (input.teams?.join() !== ids.join())
    throw Error("The bracket changed. Refresh and check the teams.");
  const score = playoffScore(ids, singles, scores);
  const seeds =
    Object.values(existing).find((r) => r?.seeds)?.seeds ??
    { A: projected.A.teams, B: projected.B.teams };
  return {
    ...existing,
    [slot]: {
      stage: stageName(slot),
      t1: "Team " + ids[0],
      t2: "Team " + ids[1],
      isPlayoff: true,
      ...score,
      ts: Date.now(),
      seeds,
      submittedBy: role === "ADMIN" ? "Admin" : role,
    },
  };
}

const laterSlot = (slot) => {
  const [tier, stage] = slot.split("-");
  return tier + "-" + next[stage];
};
// The singles players of a saved match. S2 may not have been played, but that
// player sat out Doubles 2.
export const savedSingles = ({ t1, t2, lines }) =>
  [t1, t2].map((t, i) =>
    ["D1", "D2"].map((label) => {
      const pair = lines.find((l) => l.label === label).players["team" + (i + 1)];
      return names(teamId(t)).find((n) => !pair.includes(n));
    }),
  );
// Corrects a saved match. A new winner is refused once the next match is saved.
export function editPlayoff(records, slot, { singles, scores }) {
  const original = records?.[slot];
  if (!original) throw Error("This match is no longer saved.");
  const score = playoffScore([original.t1, original.t2].map(teamId), singles, scores);
  const later = laterSlot(slot);
  if (score.win !== original.win && records[later])
    throw Error("This changes the winner. Delete " + stageName(later) + " first.");
  return {
    ...records,
    [slot]: { ...original, ...score, editedAt: Date.now(), editedBy: "Admin" },
  };
}
export function removePlayoff(records, slot) {
  const { [slot]: removed, ...rest } = records ?? {};
  if (!removed) throw Error("This match is no longer saved.");
  const later = laterSlot(slot);
  if (rest[later]) throw Error("Delete " + stageName(later) + " first.");
  return rest;
}

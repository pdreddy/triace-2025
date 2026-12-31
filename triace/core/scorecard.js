// Reads a text scorecard into courts and lists what is wrong with it.
import { validateLine, lineupErrors } from "./lineups.js";
import { setGames } from "./games.js";
import { findFixture } from "./schedule.js";

const heading = /^(?:t?riace\s*2\s+)?group\s+([AB])(?:\s+round\s+(\d+))?$/i;
const pairing = /^([AB][1-9])\s+vs\.?\s+([AB][1-9])$/i;
const summary = /^([AB][1-9])\s+won\s+(\d+)\s*-\s*(\d+)$/i;

// Keep line positions and team tags so a picker edit changes only the selected player.
export function readRows(text) {
  const lines = text.replace(/[–—]/g, "-").split("\n");
  const content = lines
    .map((s, index) => ({ s: s.trim(), index }))
    .filter((l) => l.s);
  const title = content[0]?.s.match(heading);
  if (title) content.shift();
  const header = content.shift()?.s.match(pairing);
  if (!header) return null;
  const ids = header.slice(1).map((s) => s.toUpperCase());
  const result = content[0]?.s.match(summary);
  if (result) content.shift();
  const rows = [],
    errs = [];
  for (const { s, index } of content) {
    if (/^\(won\)\s*[AB][1-9]$/i.test(s) && rows.length) {
      rows.at(-1).score += " " + s;
      continue;
    }
    const m = s.match(
      /^(([SD]\d+)\s*:\s*)(.+?)\s+vs\.?\s+(.+?)((?:\s*:\s*|\s+)(?:\d+\s*-|\[score\]).*)$/i,
    );
    if (!m) {
      errs.push("Check the format on line " + (index + 1) + ".");
      continue;
    }
    const tags = [];
    const sides = [m[3], m[4]].map((side, i) => {
      const tag = side.match(/\s*\(([AB][1-9])\)\s*$/i);
      if (tag && tag[1].toUpperCase() !== ids[i])
        errs.push(m[2] + " lists the wrong team for " + ids[i] + ".");
      tags.push(tag?.[0] ?? "");
      return side
        .replace(/\s*\([AB][1-9]\)\s*$/i, "")
        .split("/")
        .map((n) => n.trim());
    });
    rows.push({
      index,
      label: m[2].toUpperCase(),
      prefix: m[1],
      sides,
      tags,
      suffix: m[5],
      score: m[5].replace(/^\s*:?\s*/, ""),
    });
  }
  return { ids, lines, rows, errs, title, result };
}

export function court(row, ids) {
  const { label, sides } = row;
  const singles = label.startsWith("S");
  const winner = row.score.match(/\s*\(won\)\s*([AB][1-9])$/i);
  const raw = (winner ? row.score.slice(0, winner.index) : row.score).replace(
    /\s/g,
    "",
  );
  const legacy = singles && raw.match(/^(1-0|0-1)\((\d+-\d+)\)$/);
  const parts = (legacy ? legacy[2] : raw).split(",");
  if (singles ? parts.length !== 1 : ![2, 3].includes(parts.length))
    throw Error("Check the number of sets.");
  let sets1 = 0,
    sets2 = 0;
  const sets = parts.map((part, i) => {
    const match = part.match(
      /^(\d{1,2})-(\d{1,2})(?:\((\d{1,2})-(\d{1,2})\))?$/,
    );
    if (!match) throw Error("Enter a score for each set.");
    if (i === 2 && sets1 !== sets2)
      throw Error("A deciding set requires split sets.");
    const [, a, b, x, y] = match.map(Number);
    const tb = match[3] !== undefined;
    if (tb) {
      const superTB = !singles && i === 2 && Math.max(a, b) === 1;
      const target = superTB ? 10 : 7;
      if (
        Math.max(a, b) !== (superTB ? 1 : singles ? 8 : 4) ||
        Math.abs(a - b) !== 1 ||
        a > b !== x > y ||
        Math.max(x, y) !== Math.max(target, Math.min(x, y) + 2)
      )
        throw Error("Check tiebreak points and winner.");
    }
    if (a === b) throw Error("A set cannot be tied.");
    const high = Math.max(a, b);
    if (
      singles
        ? high !== 8
        : high !== 4 && !(i === 2 && high === 1 && tb)
    )
      throw Error(
        "Use 8 games for singles, 4 for doubles or a deciding tiebreak such as 1-0(10-5).",
      );
    if (a > b) sets1++;
    else sets2++;
    return {
      set: i + 1,
      team1: a,
      team2: b,
      ...(tb ? { tieBreak: { team1: x, team2: y } } : {}),
    };
  });
  if (sets1 === sets2)
    throw Error("A split doubles match needs the deciding set.");
  const winnerTeamNum = sets1 > sets2 ? 1 : 2;
  if (
    (winner && winner[1].toUpperCase() !== ids[winnerTeamNum - 1]) ||
    (legacy && legacy[1] !== sets1 + "-" + sets2)
  )
    throw Error("Winner does not match the scores.");
  return validateLine(
    {
      label,
      type: singles ? "singles" : "doubles",
      players: { team1: sides[0], team2: sides[1] },
      sets,
      ...setGames(sets),
      sets1,
      sets2,
      winnerTeamNum,
    },
    ids,
  );
}

// Turns typed sets such as [["4","2"],["1","4"],["10","7"]] into score text.
// A third set to 10 is the deciding tiebreak, which is written 1-0(10-7).
export const setsText = (sets) =>
  sets
    .filter(([a, b]) => a !== "" || b !== "")
    .map(([a, b], i) =>
      i === 2 && Math.max(a, b) >= 10
        ? (Number(a) > Number(b) ? "1-0" : "0-1") + `(${a}-${b})`
        : a + "-" + b,
    )
    .join(",");

// anyLineup accepts results saved before the lineup rules, so they can be edited.
export function parseReport(text, { anyLineup = false } = {}) {
  const draft = readRows(text);
  if (!draft)
    return {
      errs: ["Enter a team pairing such as B2 vs B1."],
      res: [],
      ids: [],
    };
  const { rows, ids, errs, title, result } = draft;
  const [a, b] = ids;
  const round = findFixture(a, b)?.round;
  if (
    !round ||
    a === b ||
    a[0] !== b[0] ||
    (title &&
      (title[1].toUpperCase() !== a[0] ||
        (title[2] && Number(title[2]) !== round)))
  )
    errs.push("The teams do not match the stated group and round.");
  const res = [];
  for (const row of rows) {
    try {
      res.push(court(row, ids));
    } catch (e) {
      errs.push(row.label + " · " + e.message);
    }
  }
  if (anyLineup) {
    const labels = rows
      .map((r) => r.label)
      .sort()
      .join();
    if (!["D1,D2,S1", "D1,S1,S2"].includes(labels))
      errs.push("Include S1, D1 and either D2 or S2 exactly once.");
  } else if (res.length === rows.length) errs.push(...lineupErrors(res, ids));
  if (!errs.length && result) {
    const wins = res.filter((r) => r.winnerTeamNum === 1).length;
    if (
      result[1].toUpperCase() !== (wins > 1 ? a : b) ||
      Number(result[2]) !== Math.max(wins, 3 - wins) ||
      Number(result[3]) !== Math.min(wins, 3 - wins)
    )
      errs.push(
        "The reported team result conflicts with the three court scores.",
      );
  }
  return { ids, res, errs, round };
}

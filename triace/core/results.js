// Turns scorecards into saved results. The server and the page share this code.
import { parseReport } from "./scorecard.js";
import { lineupErrors } from "./lineups.js";
import { countedGames } from "./games.js";
import { teamId } from "./teams.js";

const pairOf = (m) => [teamId(m.t1), teamId(m.t2)].sort().join("-");

// Saved table to a list, newest first, with corrected game totals.
export const resultList = (table) =>
  Object.entries(table || {})
    .filter(([, m]) => m?.t1 && m.t2)
    .map(([id, m]) =>
      countedGames({
        ...m,
        // Firebase returns a list with gaps as an object or with nulls.
        lines: Object.values(m.lines ?? {}).filter(Boolean),
        id,
        g1: Number(m.g1) || 0,
        g2: Number(m.g2) || 0,
        ts: Number(m.ts) || 0,
      }),
    )
    .sort((a, b) => b.ts - a.ts);
export const resultFor = (results, a, b) =>
  results.find((m) => pairOf(m) === [a, b].sort().join("-"));
// Courts won by team 1 and team 2.
export const courtsWon = (m) =>
  [1, 2].map((n) => (m.lines || []).filter((l) => l?.winnerTeamNum === n).length);

export function previewBatch(text, existing, options) {
  const blocks = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (
      !blocks.length ||
      /^\s*(?:t?riace\s*2\s+)?group\b/i.test(line) ||
      (/^\s*[AB]\d\s+vs\.?\s+[AB]\d\s*$/i.test(line) &&
        !/^\s*(?:t?riace\s*2\s+)?group[^\n]*$/i.test(blocks.at(-1)))
    )
      blocks.push(line);
    else blocks[blocks.length - 1] += "\n" + line;
  }
  const saved = new Set(resultList(existing).map(pairOf)),
    seen = new Set();
  return blocks.map((block) => {
    const report = parseReport(block, options);
    const key = [...report.ids].sort().join("-");
    report.block = block;
    if (key && saved.has(key)) {
      report.skipped = true;
      return report;
    }
    if (key && seen.has(key))
      report.errs.push("Repeated pairing in this batch.");
    if (key) seen.add(key);
    return report;
  });
}

export function mergeBatch(text, existing, stats = {}, options, by = "Admin") {
  const reports = previewBatch(text, existing, options);
  if (!reports.length || reports.length > 72)
    throw Error("Enter 1 to 72 matches.");
  stats.skipped = reports.filter((r) => r.skipped).length;
  stats.saved = reports.length - stats.skipped;
  if (!stats.saved)
    throw Error("This score is already saved. An admin can edit it on Results.");
  const merged = { ...existing };
  for (const [i, { ids, res, errs, round, skipped }] of reports.entries()) {
    if (skipped) continue;
    if (errs.length) throw Error("Match " + (i + 1) + " · " + errs.join(" "));
    const [t1, t2] = ids.map((id) => "Team " + id);
    const sum = (k) => res.reduce((n, line) => n + line[k], 0);
    const win = res.filter((l) => l.winnerTeamNum === 1).length >= 2 ? t1 : t2;
    merged[crypto.randomUUID()] = {
      t1,
      t2,
      win,
      round,
      group: ids[0][0],
      isPlayoff: false,
      s1: sum("sets1"),
      s2: sum("sets2"),
      g1: sum("g1"),
      g2: sum("g2"),
      ts: Date.now(),
      lines: res,
      submittedBy: by,
    };
  }
  return merged;
}

const setText = (s) =>
  s.team1 +
  "-" +
  s.team2 +
  (s.tieBreak ? "(" + s.tieBreak.team1 + "-" + s.tieBreak.team2 + ")" : "");
// One court for reading, such as 4-1, 1-4, 1-0 (10-7).
export const courtScore = (line) =>
  (line.sets || []).map((s) => setText(s).replace("(", " (")).join(", ");
// A saved result as the text scorecard it could have come from.
export const scoreText = ({ t1, t2, lines }) =>
  [
    teamId(t1) + " vs " + teamId(t2),
    ...lines.map(
      ({ label, players, sets }) =>
        `${label}: ${players.team1.join("/")} vs ${players.team2.join("/")}: ` +
        sets.map(setText).join(","),
    ),
  ].join("\n");

// Results saved before the lineup rules stay editable in their old format.
export function editOptions({ t1, t2, lines }) {
  const ids = [t1, t2].map((t) => t.slice(5));
  return { anyLineup: lineupErrors(lines, ids).length > 0 };
}

export function editScore(existing, id, text) {
  const original = existing[id];
  const records = Object.values(mergeBatch(text, {}, {}, editOptions(original)));
  const [next] = records;
  if (
    records.length !== 1 ||
    next.t1 !== original.t1 ||
    next.t2 !== original.t2
  )
    throw Error("Keep the original team pairing and order.");
  return {
    ...existing,
    [id]: {
      ...original,
      ...next,
      ts: original.ts ?? next.ts,
      submittedBy: original.submittedBy ?? "Admin",
      editedAt: Date.now(),
      editedBy: "Admin",
    },
  };
}

import assert from "node:assert/strict";
import test from "node:test";
import { countedGames } from "../../triace/core/games.js";
import { playerStats, rankPlayers, teamGrid } from "../../triace/core/performance.js";
import {
  playoffSeeds, playoffState, readPlayoff, removePlayoff, savePlayoff,
} from "../../triace/core/playoffs.js";
import { editScore, mergeBatch, resultList } from "../../triace/core/results.js";
import { calendar, fixtures, weekIndex } from "../../triace/core/schedule.js";
import { parseReport, setsText } from "../../triace/core/scorecard.js";
import { resultMessage, standingsMessage, whatsappLink } from "../../triace/core/share.js";
import { summarize } from "../../triace/core/season.js";
import { singlesDays } from "../../triace/core/singles.js";
import { names } from "../../triace/core/teams.js";

for (const group of ["A", "B"])
  test(group + " has a balanced nine-round schedule", () => {
    const weeks = calendar(group);
    const teams = Array.from({ length: 9 }, (_, i) => group + (i + 1));
    const rounds = weeks.filter((w) => w.round);
    assert.equal(weeks.length, 13);
    assert.equal(rounds.length, 9);
    assert.deepEqual(rounds.map((w) => w.bye).sort(), teams);
    for (const { matches, bye } of rounds) {
      assert.deepEqual(
        [bye, ...matches.flatMap((m) => [m.home, m.away])].sort(),
        teams,
      );
    }
    const games = rounds.flatMap((w) => w.matches);
    assert.equal(
      new Set(games.map((m) => [m.home, m.away].sort().join())).size,
      36,
    );
    for (const t of teams)
      for (const field of ["home", "away"])
        assert.equal(games.filter((m) => m[field] === t).length, 4);
  });

test("Central time Monday boundaries, holiday weeks and makeups", () => {
  const weeks = calendar("A");
  assert.equal(weekIndex(new Date("2026-11-30T05:59:00Z")), -1);
  assert.equal(weekIndex(new Date("2026-11-30T06:00:00Z")), 0);
  assert.equal(weekIndex(new Date("2026-12-07T06:00:00Z")), 1);
  assert.match(
    weeks[weekIndex(new Date("2026-12-29T18:00:00Z"))].label,
    /Holiday/,
  );
  assert.match(
    weeks[weekIndex(new Date("2027-01-11T06:00:00Z"))].range,
    /Jan 11/,
  );
  assert.match(
    weeks[weekIndex(new Date("2027-02-28T21:00:00Z"))].label,
    /Makeup/,
  );
  assert.equal(weekIndex(new Date("2027-03-01T06:00:00Z")), 13);
});
test("the season view joins results, marks and either team order", () => {
  const { flag } = fixtures.find((f) => f.id === "B1-B2");
  assert.equal(flag, "Round_1___Nov_30_to_Dec_6___Due_Sun__Dec_6_B1_vs_B2");
  const view = (results, completed = {}) =>
    summarize({ results, completed, playoffs: {}, teams: {} }).matches.find(
      (m) => m.id === "B1-B2",
    );
  const saved = {
    a: {
      t1: "Team B2",
      t2: "Team B1",
      win: "Team B2",
      lines: [1, 1, 2].map((winnerTeamNum) => ({ winnerTeamNum })),
    },
  };
  const mark = { "B1-B2": true };
  assert.deepEqual(view(saved, mark).score, [1, 2]); // Home team first.
  assert.equal(view(saved, mark).marked, false);
  assert.equal(view({}, mark).done, true);
  assert.equal(view({}).done, false);
});
test("typed sets become score text", () => {
  assert.equal(setsText([["4", "2"], ["1", "4"], ["10", "7"]]), "4-2,1-4,1-0(10-7)");
  assert.equal(setsText([["4", "2"], ["1", "4"], ["8", "10"]]), "4-2,1-4,0-1(8-10)");
  assert.equal(setsText([["4", "2"], ["1", "4"], ["4", "3"]]), "4-2,1-4,4-3");
  assert.equal(setsText([["10", "7"]]), "10-7");
});

test("round robin lineups follow the rules", () => {
  const good = `B2 vs B1
D1: Vivek/Raja vs Rajib/Bernard: 4-1,4-1
D2: Vivek/Dinesh vs Volkan/Bernard: 4-1,1-4,4-2
S1: Raja vs Rajib: 8-7(7-5)`;
  const errors = (text) => parseReport(text).errs.join(" ");
  assert.equal(errors(good), "");
  assert.match(
    errors(good.replace("D2: Vivek/Dinesh", "D2: Raja/Vivek")),
    /B2 used the same pair/,
  );
  assert.match(
    errors(good.replace("S1: Raja", "S1: Dinesh")),
    /B2 singles must be Rajasekhar Mangalampally/,
  );
  assert.match(
    errors(good.replace("D1:", "DX:").replace("D2:", "D1:").replace("DX:", "D2:")),
    /look swapped/,
  );
  assert.match(errors(good.replace(/D2: .*/, "S2: Vivek vs Volkan: 8-1")), /D1, D2 and S1/);
  assert.match(errors(good.replace("8-7(7-5)", "9-7")), /Use 8 games/);

  // A result saved in the old format can be corrected, a new one cannot be saved.
  const old = good.replace(/D2: .*/, "S2: Dinesh vs Volkan: 8-1");
  assert.throws(() => mergeBatch(old, {}), /D1, D2 and S1/);
  const lines = parseReport(old, { anyLineup: true }).res;
  const saved = { a: { t1: "Team B2", t2: "Team B1", lines, ts: 1 } };
  assert.equal(editScore(saved, "a", old.replace("8-1", "8-3")).a.lines[1].g2, 3);
  const valid = { a: { ...saved.a, lines: parseReport(good).res } };
  assert.throws(() => editScore(valid, "a", old), /D1, D2 and S1/);
});

test("a deciding tiebreak counts as no games", () => {
  const { res } = parseReport(`B2 vs B1
D1: Vivek/Raja vs Rajib/Bernard: 4-1,1-4,1-0(10-7)
D2: Vivek/Dinesh vs Volkan/Bernard: 4-1,1-4,4-2
S1: Raja vs Rajib: 8-6`);
  const games = (lines) => lines.map((l) => [l.g1, l.g2, l.winnerTeamNum]);
  const expected = [[5, 5, 1], [9, 7, 1], [8, 6, 1]];
  assert.deepEqual(games(res), expected);
  // Saved while the tiebreak still counted as a game.
  const old = { g1: 23, g2: 18, lines: [{ ...res[0], g1: 6 }, res[1], res[2]] };
  const fixed = countedGames(old);
  assert.deepEqual([fixed.g1, fixed.g2], [22, 18]);
  assert.deepEqual(games(fixed.lines), expected);
  assert.deepEqual(countedGames(fixed), fixed); // Never subtracted twice.
});

test("singles days show who still needs to play", () => {
  // Team A1 plays its first matches. Each entry is that match's singles player.
  const a1 = (players) =>
    singlesDays(
      players.map((name, i) => ({
        t1: "Team A" + (i + 2),
        t2: "Team A1",
        lines: [].concat(name).map((n) => ({
          type: "singles",
          players: { team1: ["?"], team2: [n] },
        })),
      })),
    ).find((t) => t.id === "A1");
  const [y, d, s] = ["Yogesh Dhadge", "Dinkar Bhardwaj", "Sudarshan Paliwal"];
  const start = a1([]);
  assert.deepEqual(
    [start.needed, start.left, start.missing, start.status],
    [2, 8, 6, "open"],
  );
  assert.deepEqual(a1([y, y, y, d]).days, { [y]: 3, [d]: 1, [s]: 0 });
  assert.equal(a1([y, y, y, d]).status, "open"); // 3 missing, 4 left.
  assert.equal(a1([y, y, y, y]).status, "tight"); // 4 missing, 4 left.
  assert.equal(a1([y, y, y, y, y]).status, "short"); // 4 missing, 3 left.
  assert.equal(a1([y, d, s, y, d, s]).status, "done");
  // The older two-singles format still counts one day each.
  assert.deepEqual(a1([[y, d], [y, y]]).days, { [y]: 2, [d]: 1, [s]: 0 });
});

test("playoff seeds follow the standings and the singles minimum", () => {
  // The lower-numbered team always wins. Singles rotate unless told otherwise.
  const season = (groups, singlesFor = (id, n) => names(id)[n % 3]) => {
    const played = {}, records = {};
    for (const group of groups)
      for (const { home, away } of fixtures.filter((f) => f.group === group)) {
        const turn = (id) => (played[id] = (played[id] ?? -1) + 1);
        const one = home < away ? 1 : 2;
        const court = (type, players) => ({
          type, winnerTeamNum: one, g1: 0, g2: 0, players,
          sets: [{ team1: one === 1 ? 8 : 0, team2: one === 1 ? 0 : 8 }],
        });
        records[home + away] = {
          t1: "Team " + home, t2: "Team " + away, g1: 0, g2: 0,
          lines: [
            court("doubles"), court("doubles"),
            court("singles", {
              team1: [singlesFor(home, turn(home))],
              team2: [singlesFor(away, turn(away))],
            }),
          ],
        };
      }
    return records;
  };
  const ids = (group, list) => list.map((n) => group + n);
  assert.deepEqual(playoffSeeds([]).A, { teams: [], skipped: [], complete: false });

  const one = playoffSeeds(resultList(season(["A"])));
  assert.deepEqual(one.A.teams, ids("A", [1, 2, 3, 4, 5, 6]));
  assert.equal(one.A.complete, true);
  assert.deepEqual(one.B.teams, []);

  // B2 and B8 never rotate. B2 loses its place. B8 never had one.
  const both = playoffSeeds(
    resultList(
      season(["A", "B"], (id, n) => names(id)[["B2", "B8"].includes(id) ? 0 : n % 3]),
    ),
  );
  assert.deepEqual(both.B.teams, ids("B", [1, 3, 4, 5, 6, 7]));
  assert.deepEqual(both.B.skipped, ["B2"]);
});

test("playoff scores follow the best-of-five rules", () => {
  const ids = ["A1", "B2"];
  const singles = [["Yogesh", "Dinkar"], ["Vivek", "Raja"]];
  const read = (scores, players = singles) => readPlayoff(ids, players, scores);
  const five = ["4-1,4-1", "3-8", "4-1,1-4,1-0(10-5)", "6-8", "10-7"];
  const full = read(five);
  assert.deepEqual([full.errs, full.wins], [[], [3, 2]]);
  assert.deepEqual(full.lines.map((l) => l.label), ["D1", "S1", "D2", "S2", "D3"]);
  // D1 leaves out singles 1, D2 leaves out singles 2, D3 is both of them.
  assert.deepEqual(full.lines.map((l) => l.players.team1), [
    ["Dinkar Bhardwaj", "Sudarshan Paliwal"],
    ["Yogesh Dhadge"],
    ["Yogesh Dhadge", "Sudarshan Paliwal"],
    ["Dinkar Bhardwaj"],
    ["Yogesh Dhadge", "Dinkar Bhardwaj"],
  ]);
  assert.deepEqual([full.lines[4].g1, full.lines[4].g2], [0, 0]);
  const sweep = ["4-1,4-1", "8-3", "4-1,4-1"];
  assert.deepEqual(read(sweep).wins, [3, 0]);
  assert.match(read([...sweep, "8-1"]).errs[0], /S2 · Leave empty/);
  assert.match(read(sweep.slice(0, 2)).errs[0], /Enter the D2 score/);
  assert.match(read(["4-1,4-1", "", "4-1,4-1"]).errs[0], /Enter the S1 score/);
  for (const bad of ["10-9", "9-7", "12-9", "1-0"])
    assert.match(read([...five.slice(0, 4), bad]).errs[0], /D3/, bad);
  assert.deepEqual(read([...five.slice(0, 4), "12-10"]).errs, []);
  assert.match(read(five, [["Yogesh", "Yogesh"], singles[1]]).errs[0], /A1/);

  const seeds = (n, complete) => ({
    teams: [1, 2, 3, 4, 5, 6].map((i) => n + i),
    complete,
  });
  const ready = { A: seeds("A", true), B: seeds("B", true) };
  const early = { A: seeds("A", true), B: seeds("B", false) };
  const pick = (id) => names(id).slice(0, 2);
  const entry = (slot, teams) => ({ slot, teams, singles: teams.map(pick), scores: sweep });
  const m1 = entry("goat-m1", ["A3", "B2"]);
  assert.throws(() => savePlayoff({}, m1, "A3", early), /Only an admin/);
  assert.throws(() => savePlayoff({}, m1, "A1", ready), { status: 403 });
  assert.throws(() => savePlayoff({}, entry("goat-f", ["A1", "B1"]), "ADMIN", ready), /not decided/);
  assert.throws(() => savePlayoff({}, entry("goat-m1", ["A2", "B2"]), "ADMIN", ready), /bracket changed/);
  let saved = savePlayoff(null, m1, "ADMIN", early);
  assert.throws(() => savePlayoff(saved, m1, "A3", ready), /already saved/);
  // Later round-robin corrections cannot move teams.
  const moved = { A: { ...ready.A, teams: [...ready.A.teams].reverse() }, B: ready.B };
  assert.deepEqual(playoffState(saved, moved).teams["goat-s1"], ["A1", "A3"]);
  saved = savePlayoff(saved, entry("goat-s1", ["A1", "A3"]), "A3", moved);
  assert.equal(saved["goat-s1"].submittedBy, "A3");
  assert.throws(() => removePlayoff(saved, "goat-m1"), /Delete GOAT · Semifinal 1 first/);
  assert.deepEqual(Object.keys(removePlayoff(saved, "goat-s1")), ["goat-m1"]);
});
test("one damaged record does not stop the pages", () => {
  const [good] = Object.values(
    mergeBatch(
      "A2 vs A9\nD1: Durga/Srinath vs Vikas/Vinod: 4-2,4-1\n" +
        "D2: Satish/Srinath vs Sivaji/Vinod: 4-1,4-2\nS1: Durga vs Vikas: 6-8",
      {},
    ),
  );
  const view = (results, playoffs = {}) =>
    summarize({ results, playoffs, completed: {}, teams: {} });
  const points = (s) => s.tables.A.find((r) => r.team === "A2").points;
  const [a, b, c] = good.lines;
  assert.equal(points(view({ x: { ...good, lines: [null, a, b, c] } })), 1);
  assert.equal(points(view({ x: { ...good, lines: { 1: a, 2: b, 3: c } } })), 1);
  assert.equal(points(view({ x: { ...good, lines: undefined } })), 1);
  assert.deepEqual(view({}, { "goat-m1": { t1: "Team A3", t2: "Team B2" } }).bracket.saved, {});
});
test("shared messages name whole teams and put the winner first", () => {
  const card =
    "A9 vs A2\nD1: Vikas/Vinod vs Durga/Srinath: 2-4,4-2,0-1(7-10)\n" +
    "D2: Sivaji/Vinod vs Satish/Srinath: 1-4,3-4(5-7)\nS1: Vikas vs Durga: 8-6";
  const season = summarize({
    results: mergeBatch(card, {}), playoffs: {}, completed: {}, teams: {},
  });
  assert.equal(
    resultMessage(season.latest[0], "Round 1", "https://site/history.html"),
    `🎾 *TriAce · Round 1*
*Team A2 beat Team A9 2-1*
A2: Durga, Satish, Srinath
A9: Vikas, Sivaji, Vinod

D1: Durga/Srinath beat Vikas/Vinod 4-2, 2-4, 10-7
D2: Satish/Srinath beat Sivaji/Vinod 4-1, 4-3
S1: Vikas beat Durga 8-6

https://site/history.html`,
  );
  const table = standingsMessage("A", season.tables.A, "https://site/standings.html");
  assert.match(table, /^🎾 \*TriAce · Group A standings\*\n1\. \*A2\* Durga, Satish, Srinath · 1-0 · \+1 pts\n/);
  assert.match(table, /9\. \*A9\* Vikas, Sivaji, Vinod · 0-1 · -1 pts\n/);
  const link = new URL(whatsappLink(table));
  assert.equal(link.origin + link.pathname, "https://wa.me/");
  assert.equal(link.searchParams.get("text"), table);
});
test("performance counts courts for players and teams", () => {
  const card =
    "A9 vs A2\nD1: Vikas/Vinod vs Durga/Srinath: 2-4,4-2,0-1(7-10)\n" +
    "D2: Sivaji/Vinod vs Satish/Srinath: 1-4,3-4\nS1: Vikas vs Durga: 8-6";
  const season = summarize({
    results: mergeBatch(card, {}), playoffs: {}, completed: {}, teams: {},
  });
  const players = playerStats(season.latest);
  assert.equal(players.length, 54);
  const find = (first) => players.find((p) => p.name.startsWith(first));
  // Durga won D1 on a tiebreak, 6-6 in games, and lost S1 6-8.
  assert.deepEqual(find("Durga").doubles, { won: 1, lost: 0, games: 0 });
  assert.deepEqual(find("Durga").singles, { won: 0, lost: 1, games: -2 });
  assert.deepEqual(find("Durga").all, { won: 1, lost: 1, games: -2 });
  assert.deepEqual(find("Srinath").all, { won: 2, lost: 0, games: 4 });

  const all = rankPlayers(players, "all");
  assert.deepEqual([all[0].name, all[0].place, all[0].percent], ["Srinath Elitem", 1, 100]);
  assert.deepEqual([all[6].place, all[6].percent], [null, null]);
  assert.deepEqual(
    rankPlayers(players, "singles").slice(0, 2).map((p) => p.name),
    ["Vikas Reddy", "Durga Kalavakolanu"],
  );
  const grid = teamGrid(season.matches, "A");
  const cell = (a, b) => grid.find((r) => r.team === a).cells.find((c) => c.team === b);
  assert.deepEqual(cell("A2", "A9").score, [2, 1]);
  assert.deepEqual(cell("A9", "A2").score, [1, 2]);
  assert.equal(cell("A1", "A2").score, null);
  assert.equal(cell("A2", "A2").self, true);
});

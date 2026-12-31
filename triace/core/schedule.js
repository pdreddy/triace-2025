// Each pair lists the home team first. The final digit is the bye.
// Both groups reverse 5–4, 3–7 and 5–8 from the supplied draw for a 4/4 split.
const rounds = [
  ["Nov 30 to Dec 6", "29 38 47 56 1", "12 49 85 67 3"],
  ["Dec 7 to Dec 13", "91 72 63 45 8", "91 72 63 45 8"],
  ["Dec 14 to Dec 20", "18 97 25 34 6", "18 97 25 34 6"],
  ["Dec 21 to Dec 27", "71 68 59 32 4", "71 68 59 32 4"],
  ["Jan 11 to Jan 17", "16 75 84 93 2", "16 75 84 93 2"],
  ["Jan 18 to Jan 24", "51 46 73 28 9", "51 46 73 28 9"],
  ["Jan 25 to Jan 31", "14 53 62 89 7", "14 53 62 89 7"],
  ["Feb 1 to Feb 7", "31 24 96 87 5", "31 24 96 87 5"],
  ["Feb 8 to Feb 14", "12 49 85 67 3", "29 38 47 56 1"],
];
const seasonStart = Date.UTC(2026, 10, 30); // Monday of round 1.
const breakWeek = (range, label) => ({ range, label });

// The date text is part of saved completion flags, so its wording must not change.
const flagKey = (n, range, home, away) =>
  `Round ${n} · ${range} · Due Sun, ${range.split(" to ")[1]}_${home}_vs_${away}`
    .replace(/[^\w]/g, "_");

// Thirteen calendar weeks. Break weeks have a label and no matches.
export function calendar(group) {
  const weeks = rounds.map(([range, a, b], i) => {
    const pairs = (group === "A" ? a : b).split(" ");
    const bye = group + pairs.pop();
    const round = i + 1;
    return {
      round,
      range,
      due: "Sun, " + range.split(" to ")[1],
      bye,
      matches: pairs.map(([h, w]) => {
        const [home, away] = [group + h, group + w];
        return { id: home + "-" + away, group, round, home, away,
          flag: flagKey(round, range, home, away) };
      }),
    };
  });
  return [
    ...weeks.slice(0, 4),
    breakWeek("Dec 28 to Jan 3", "Holiday break"),
    breakWeek("Jan 4 to Jan 10", "Holiday break"),
    ...weeks.slice(4),
    breakWeek("Feb 15 to Feb 21", "Makeup matches only"),
    breakWeek("Feb 22 to Feb 28", "Makeup matches only"),
  ];
}
export const fixtures = ["A", "B"].flatMap((g) =>
  calendar(g).flatMap((w) => w.matches || []),
);
// Finds a fixture by its two teams in either order.
export const findFixture = (a, b) =>
  fixtures.find((m) => [m.home, m.away].includes(a) && [m.home, m.away].includes(b) && a !== b);
export const flagTable = (group) => (group === "A" ? "Schedule" : "ScheduleB");

const central = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
// Weeks run Monday to Sunday in US Central time. Before the season it is negative.
export function weekIndex(now = new Date()) {
  const [month, day, year] = central.format(now).split("/").map(Number);
  return Math.floor((Date.UTC(year, month - 1, day) - seasonStart) / 604800000);
}
// The round being played, or the next one during a break.
export function currentRound(now) {
  const weeks = calendar("A");
  const index = Math.max(0, weekIndex(now));
  return weeks.slice(index).find((w) => w.round)?.round ?? 9;
}

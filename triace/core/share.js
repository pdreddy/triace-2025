// Plain messages for WhatsApp, where *stars* make bold text.
import { courtsWon } from "./results.js";
import { firstNames, teamId } from "./teams.js";

const signed = (n) => (n > 0 ? "+" + n : String(n));
const first = (name) => name.split(" ")[0];
const pair = (n, a, b) => (n === 1 ? [a, b] : [b, a]);

// Each court from its winner's side, such as 4-2, 2-4, 10-7.
function courtText(line) {
  const n = line.winnerTeamNum;
  const sides = pair(n, line.players?.team1, line.players?.team2).map(
    (players) => players?.map(first).join("/") || "?",
  );
  const sets = (line.sets ?? []).map((set) => {
    const { team1, team2 } = Math.max(set.team1, set.team2) === 1 && set.tieBreak ? set.tieBreak : set;
    return pair(n, team1, team2).join("-");
  });
  return `${line.label}: ${sides[0]} beat ${sides[1]} ${sets.join(", ")}`.trim();
}
// title says which match it was, such as "Round 5" or "GOAT · Final".
export function resultMessage(result, title, link) {
  const won = courtsWon(result);
  const n = won[0] > won[1] ? 1 : 2;
  const [winner, loser] = pair(n, teamId(result.t1), teamId(result.t2));
  return [
    `🎾 *TriAce · ${title}*`,
    `*Team ${winner} beat Team ${loser} ${pair(n, ...won).join("-")}*`,
    `${winner}: ${firstNames(winner)}`,
    `${loser}: ${firstNames(loser)}`,
    "",
    ...(result.lines ?? []).map(courtText),
    "",
    link,
  ].join("\n").replace(/\n{3,}/g, "\n\n");
}
// rows are the ranked rows of one group.
export const standingsMessage = (group, rows, link) =>
  [
    `🎾 *TriAce · Group ${group} standings*`,
    ...rows.map(
      (r, i) =>
        `${i + 1}. *${r.team}* ${firstNames(r.team)} · ${r.wins}-${r.losses} · ${signed(r.points)} pts`,
    ),
    "",
    link,
  ].join("\n");
// Opens WhatsApp, where the sender picks the chat.
export const whatsappLink = (message) =>
  "https://wa.me/?text=" + encodeURIComponent(message);

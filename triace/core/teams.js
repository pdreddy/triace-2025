// Teams and players. Everything else looks names up here.
import roster from "./roster.json" with { type: "json" };

export const groups = ["A", "B"];
export const teamIds = Object.keys(roster);
export const groupTeams = (group) => teamIds.filter((id) => id[0] === group);
export const isTeam = (id) => teamIds.includes(id);
// { combined, players: [{ name, role, rating, pprc }] }
export const team = (id) => roster[id];
export const names = (id) =>
  isTeam(id) ? roster[id].players.map((p) => p.name) : [];
export const captain = (id) => names(id)[0];
// A team is always three players. This is the short form for lists and tables.
export const firstNames = (id) =>
  names(id).map((name) => name.split(" ")[0]).join(", ");

// Saved records name teams as "Team A1".
export const teamName = (id) => "Team " + id;
export const teamId = (name) => String(name ?? "").replace(/^Team /, "");

const normalized = (text) => text.trim().replace(/\s+/g, " ").toLowerCase();
// Accepts a full name or a first name that only one player on the team has.
export function resolvePlayer(id, input) {
  if (typeof input !== "string" || !input.trim()) return null;
  const value = normalized(input);
  // Confirmed B2 short names. Never guess a player based on spelling similarity.
  const short = id === "B2" && ["vivek", "raja"].includes(value);
  const matches = names(id).filter((name) => {
    const full = normalized(name);
    return short
      ? full.startsWith(value)
      : full === value || full.split(" ")[0] === value;
  });
  return matches.length === 1 ? matches[0] : null;
}

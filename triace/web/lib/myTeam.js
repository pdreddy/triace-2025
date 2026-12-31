// The team a visitor follows. Kept on this device only.
import { isTeam } from "../../core/teams.js";
import { useRole } from "../api/session.js";
import { createStore } from "./store.js";

const key = "triace-team";
let saved = null;
try {
  saved = localStorage.getItem(key);
} catch {} // Private browsing can block storage.
const chosen = createStore(isTeam(saved) ? saved : null);

export function followTeam(id) {
  chosen.set(id || null);
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {}
}
// A signed-in captain follows their own team unless they picked another.
export function useMyTeam() {
  const role = useRole();
  return chosen.use() ?? (isTeam(role) ? role : null);
}

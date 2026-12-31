// Balls and fees.
import { change } from "./season.js";

// changes is { balls }, { fees } or both.
export const updateTeam = (id, changes) => change("PATCH", "/teams/" + id, changes);

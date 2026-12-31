// Playoff scores.
import { change } from "./season.js";

export const savePlayoff = ({ slot, teams, singles, scores }) =>
  change("POST", "/playoffs", { slot, teams, singles, scores });
// original is the stored record, so nobody overwrites a newer change.
export const updatePlayoff = (slot, { singles, scores }, original) =>
  change("PUT", "/playoffs/" + slot, { singles, scores, original });
export const deletePlayoff = (slot) => change("DELETE", "/playoffs/" + slot);

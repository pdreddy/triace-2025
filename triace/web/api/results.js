// Round-robin scores.
import { change } from "./season.js";

// text is one scorecard, or many when an admin sends them.
export const saveResults = (text) => change("POST", "/results", { text });
// original is the stored record, so nobody overwrites a newer change.
export const updateResult = (id, text, original) =>
  change("PUT", "/results/" + encodeURIComponent(id), { text, original });
export const deleteResult = (id, original) =>
  change("DELETE", "/results/" + encodeURIComponent(id), { original });

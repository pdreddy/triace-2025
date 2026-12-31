// Marks a fixture as played before its score is in.
import { change } from "./season.js";

export const markPlayed = (id, done) => change("PUT", "/fixtures/" + id, { done });

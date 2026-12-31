// Reads the season, keeps it fresh and applies changes at once.
import { summarize } from "../../core/season.js";
import { createStore } from "../lib/store.js";
import { request } from "./client.js";
import { expired } from "./session.js";

const interval = 5000;
const season = createStore(null, start);
const problem = createStore("");
let revision = 0;
let last = "";

function apply(data) {
  const text = JSON.stringify(data);
  if (text !== last) season.set(summarize(data));
  last = text;
  problem.set("");
}
export async function refresh() {
  const id = ++revision;
  try {
    let saved;
    const data = await request("GET", "/season", undefined, (res) => {
      saved = res.headers.has("x-saved-copy"); // Set by public/sw.js.
    });
    if (id !== revision) return;
    apply(data);
    if (saved) problem.set("No connection. These are the last scores saved on this device.");
  } catch (e) {
    if (id === revision) problem.set(e.message);
  }
}
function start() {
  const visible = () => !document.hidden && refresh();
  refresh();
  setInterval(visible, interval);
  document.addEventListener("visibilitychange", visible);
}
// Sends a change. The answer holds the new season, so pages update at once.
export async function change(method, path, body = {}) {
  try {
    const { season: data, ...rest } = await request(method, path, body);
    revision++; // An older read still on its way must not undo this.
    if (data) apply(data);
    else refresh(); // Saved, but the server could not read it back.
    return rest;
  } catch (e) {
    if (e.status === 401) expired();
    throw e;
  }
}
export const useSeason = season.use;
export const useProblem = problem.use;

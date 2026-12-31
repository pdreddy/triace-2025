// /api/season · everything the pages show, in one read
import { fixtures, flagTable } from "../../core/schedule.js";
import { tagged } from "../http.js";

// Turns the stored tables into plain names.
//   results    { id: match }        round-robin results
//   playoffs   { slot: match }      playoff results
//   completed  { "A2-A9": true }    fixtures marked as played by hand
//   teams      { A1: { balls, fees } }
export const seasonView = (data) => ({
  results: data.regular ?? {},
  playoffs: data.playoff ?? {},
  completed: Object.fromEntries(
    fixtures
      .filter((f) => data[flagTable(f.group)]?.[f.flag] === true)
      .map((f) => [f.id, true]),
  ),
  teams: data.TeamData ?? {},
});

const part = (pick) => async ({ store, headers }) =>
  tagged(
    "application/json",
    JSON.stringify(pick(seasonView(await store.read()))),
    headers["if-none-match"],
  );
export default {
  "GET /season": part((s) => s),
  "GET /results": part((s) => s.results),
  "GET /playoffs": part((s) => s.playoffs),
  "GET /fixtures": part((s) => s.completed),
  "GET /teams": part((s) => s.teams),
};

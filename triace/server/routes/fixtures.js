// /api/fixtures · marks a fixture as played before its score is entered
import { fixtures, flagTable } from "../../core/schedule.js";
import { requireTeam } from "../auth.js";
import { fail } from "../http.js";

export default {
  "PUT /fixtures/:id": async ({ role, id, input, store }) => {
    const fixture = fixtures.find((f) => f.id === id);
    if (!fixture) throw fail(404, "Unknown fixture.");
    requireTeam(role, [fixture.home, fixture.away]);
    if (typeof input.done !== "boolean") throw fail(422, "Send done as true or false.");
    await store.write(flagTable(fixture.group) + "/" + fixture.flag, input.done);
  },
};

// /api/teams · balls collected and fees
import { isTeam } from "../../core/teams.js";
import { requireTeam } from "../auth.js";
import { fail } from "../http.js";

const valid = {
  fees: (v) => typeof v === "boolean",
  balls: (v) => Number.isInteger(v) && v >= 0 && v <= 100,
};
export default {
  // Send balls, fees or both. A captain may change only their own team.
  "PATCH /teams/:id": async ({ role, id, input, store }) => {
    if (!isTeam(id)) throw fail(404, "Unknown team.");
    requireTeam(role, [id]);
    const changes = Object.entries(input);
    if (!changes.length || !changes.every(([k, v]) => Object.hasOwn(valid, k) && valid[k](v)))
      throw fail(422, "Balls must be 0 to 100 and fees paid or unpaid.");
    for (const [field, value] of changes)
      await store.write("TeamData/" + id + "/" + field, value);
  },
};

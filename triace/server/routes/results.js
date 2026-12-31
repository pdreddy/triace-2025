// /api/results · round-robin scores
import { editScore, mergeBatch, previewBatch } from "../../core/results.js";
import { requireAdmin, requireTeam } from "../auth.js";
import { checked, fail, unchanged } from "../http.js";

export default {
  // text holds one scorecard. An admin may send up to 72 at once.
  "POST /results": async ({ role, input, save }) => {
    requireTeam(role);
    if (typeof input.text !== "string") throw fail(422, "Enter a scorecard.");
    if (role !== "ADMIN") {
      const reports = previewBatch(input.text, {});
      if (reports.length !== 1) throw fail(422, "Enter one match at a time.");
      if (reports[0].ids.length) requireTeam(role, reports[0].ids);
    }
    const stats = {};
    const by = role === "ADMIN" ? "Admin" : role;
    await save("regular", (records) =>
      checked(() => mergeBatch(input.text, records, stats, undefined, by)),
    );
    return stats;
  },
  // original is the record the admin was looking at.
  "PUT /results/:id": async ({ role, id, input, save }) => {
    requireAdmin(role);
    if (typeof input.text !== "string") throw fail(422, "Enter a scorecard.");
    await save("regular", (records) => {
      unchanged(records, id, input.original);
      return checked(() => editScore(records, id, input.text));
    });
  },
  "DELETE /results/:id": async ({ role, id, input, save }) => {
    requireAdmin(role);
    await save("regular", (records) => {
      unchanged(records, id, input.original);
      const { [id]: removed, ...rest } = records;
      return rest;
    });
  },
};

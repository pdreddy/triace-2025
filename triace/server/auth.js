import { fail } from "./http.js";
// Without ids any signed-in captain passes. The admin always passes.
export function requireTeam(role, ids) {
  if (!role) throw fail(401, "Sign in with your team password first.");
  if (role !== "ADMIN" && ids && !ids.includes(role))
    throw fail(403, "Team " + role + " cannot change this.");
}
export function requireAdmin(role) {
  if (!role) throw fail(401, "Sign in as admin first.");
  if (role !== "ADMIN") throw fail(403, "Only an admin can do this.");
}

// Sign in once and every page knows. The password itself is never kept.
import { createStore } from "../lib/store.js";
import { request } from "./client.js";

// undefined while loading, null when signed out, else ADMIN or a team id.
const role = createStore(undefined, async () => {
  try {
    role.set((await request("GET", "/session")).role);
  } catch {
    role.set(null);
  }
});
export const useRole = role.use;
export async function signIn(code) {
  role.set((await request("POST", "/session", { code })).role);
}
export async function signOut() {
  await request("DELETE", "/session", {});
  role.set(null);
}
// The server ended the session, for example after 12 hours.
export const expired = () => role.set(null);
export const canEdit = (who, ...ids) => who === "ADMIN" || ids.includes(who);

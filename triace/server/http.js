// Plain response objects, so the same API runs on Node and on Netlify.
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const reply = (status, body, headers = {}) => ({
  status,
  headers: { "Cache-Control": "no-store", ...headers },
  body,
});
export const json = (value, headers) =>
  reply(200, JSON.stringify(value), {
    "Content-Type": "application/json",
    ...headers,
  });
// Adds an ETag, so an unchanged answer costs almost nothing.
export function tagged(type, body, ifNoneMatch) {
  const tag = createHash("sha256").update(body).digest("base64url");
  const headers = {
    "Content-Type": type,
    "Cache-Control": "no-cache",
    ETag: 'W/"' + tag + '"',
  };
  return ifNoneMatch?.includes(tag)
    ? { status: 304, headers }
    : { status: 200, headers, body };
}
// An error whose message is safe to show to the visitor.
export const fail = (status, message) =>
  Object.assign(Error(message), { status });
export function failure(e) {
  if (!e.status) console.error(e.message);
  return reply(e.status ?? 400, e.status ? e.message : "Request failed");
}
// Refuses a change made from an older copy of a saved record.
export function unchanged(records, id, original) {
  if (!Object.hasOwn(records ?? {}, id) || !isDeepStrictEqual(original, records[id]))
    throw fail(409, "This score changed or was removed. Reload and try again.");
}
// Runs a rule check. A broken rule becomes a 422 with its own message.
export function checked(run) {
  try {
    return run();
  } catch (e) {
    throw Object.assign(e, { status: e.status ?? 422 });
  }
}

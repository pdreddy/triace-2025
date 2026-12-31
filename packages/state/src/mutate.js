// The Postgres counterpart of Firebase's transaction(): read the document with its revision, apply a pure operation, write it back only if
// nobody else changed it meanwhile, and start again if somebody did. The operation is the same (state, ctx) => ({ state, result }) the Cloud
// Functions use today, so the business rules in @traice/core and @ladder/core are reused as they are.

export class StateConflict extends Error { constructor(key, attempts) { super(`The data changed ${attempts} times while saving "${key}". Try again.`); this.name = 'StateConflict'; this.key = key; } }

// A store has two calls, matching the SQL functions get_state and put_state:
//   get(key)                       -> { state, revision }  (a missing document is { state: {}, revision: 0 })
//   put(key, expectedRevision, state) -> the new revision, or null when the revision had moved on
export async function mutateState(store, key, operation, { retries = 5, now = () => Date.now() } = {}) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { state, revision } = await store.get(key);
    // The operation gets a copy: a throw leaves the stored document untouched, and so does an abort (returning undefined).
    const out = operation(structuredClone(state ?? {}), { now: now(), attempt });
    if (out === undefined) return { aborted: true };
    const saved = await store.put(key, revision, out.state);
    if (saved !== null) return { result: out.result, revision: saved, attempts: attempt };
  }
  throw new StateConflict(key, retries);
}

// A store on any Postgres client that has query(sql, params) -> { rows }: pg, PGlite, or a thin wrapper over supabase-js rpc().
export const pgStore = client => ({
  async get(key) {
    const { rows } = await client.query('select state, revision::text as revision from get_state($1)', [key]);
    return rows[0] ? { state: rows[0].state, revision: Number(rows[0].revision) } : { state: {}, revision: 0 };
  },
  async put(key, expected, state) {
    const { rows } = await client.query('select put_state($1, $2, $3::jsonb) as revision', [key, expected, JSON.stringify(state)]);
    return rows[0].revision === null ? null : Number(rows[0].revision);
  }
});

// One Supabase client for the KOC pages, with the same storage key as the rest of the app: sign in once, signed in everywhere.
import { createClient } from '@supabase/supabase-js';
import { createRpc, createKocReads } from '../../../src/services/supabaseReads.js';
import { createDb } from '../supabaseDb.js';

const env = import.meta.env ?? {}, url = String(env.VITE_SUPABASE_URL || '').replace(/\/$/, ''), anonKey = env.VITE_SUPABASE_ANON_KEY;
if (!url || !anonKey) throw new Error('Supabase setup is missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
export const supabase = createClient(url, anonKey);
export const uidOf = user => (typeof user?.app_metadata?.legacy_uid === 'string' && user.app_metadata.legacy_uid ? user.app_metadata.legacy_uid : user?.id);

export async function call(name, data = {}) {
  const token = (await supabase.auth.getSession()).data?.session?.access_token || anonKey;
  let response;
  try { response = await fetch(`${url}/functions/v1/api/${name}`, { method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }); }
  catch { throw Object.assign(new Error('Could not reach the server. Check your connection and retry.'), { code: 'unavailable' }); }
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.error) throw Object.assign(new Error(body?.error?.message || `The request failed (${response.status}).`), { code: body?.error?.code || 'internal' });
  return body.result;
}
const seasonReads = createKocReads({ rpc: createRpc({ url, key: anonKey }) }), SEASON = /^\/?(koc_s3|KOC2DB|KOC2DBPONEW)(\/|$)/;
const privateGet = async path => (await call('kocRead', { path })).value ?? null;
function privateSubscribe(path, callback, onError = () => {}, intervalMs = 15000) {   // account and player records: checked per person, so read through the server
  let stopped = false; const run = () => privateGet(path).then(value => { if (!stopped) callback(value); }, error => { if (!stopped) onError(error); });
  run(); const timer = setInterval(() => { if (document.visibilityState === 'visible') run(); }, intervalMs);
  return () => { stopped = true; clearInterval(timer); };
}
export const database = createDb({
  reads: { get: path => (SEASON.test(path) ? seasonReads.get(path) : privateGet(path)), subscribe: (path, cb, onError) => (SEASON.test(path) ? seasonReads.subscribe(path, cb, onError) : privateSubscribe(path, cb, onError)) },
  write: ops => call('kocWrite', { ops })
});

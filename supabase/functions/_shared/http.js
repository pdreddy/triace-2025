// The HTTP face of the callables: POST <anything>/<function name> with {"data": ...} -> {"result": ...} or {"error": {"status", "message"}}
// (the same envelope Firebase callables use). Who the caller is comes from `authenticate(request)`, supplied by the Edge Function entry:
// phase D of docs/SUPABASE_APP.md replaces it with Supabase Auth; until then nothing deploys this.
import { CallableError, runCallable } from './dispatch.js';

const STATUS = { 'invalid-argument': 400, unauthenticated: 401, 'permission-denied': 403, 'not-found': 404, 'failed-precondition': 400, aborted: 409, internal: 500 };
// Browsers call this from another address, so every answer says who may read it. Sign-in is by the Authorization header (no cookies), so any origin is safe.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const reply = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function handle(request, { authenticate, store, ...options }) {
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405, { error: { status: 'method-not-allowed', message: 'Use POST.' } });
  const name = new URL(request.url).pathname.split('/').filter(Boolean).pop();
  let body; try { body = await request.json(); } catch { return reply(400, { error: { status: 'failed-precondition', message: 'Send a JSON body.' } }); }
  try {
    const caller = await authenticate(request);
    return reply(200, { result: await runCallable(name, body?.data, caller, store, options) });
  } catch (error) {
    const e = error instanceof CallableError ? error : new CallableError('internal', 'Could not complete the request.');
    return reply(STATUS[e.code] ?? 500, { error: { status: e.code, message: e.message } });
  }
}

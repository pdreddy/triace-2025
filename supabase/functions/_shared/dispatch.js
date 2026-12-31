// One entry point for every callable: the simple table (callables.js) and the ones with their own steps (handlers.js).
import { CALLABLES, CallableError, ROOT_KEY, mutate, newId, runSimple } from './callables.js';
import { HANDLERS } from './handlers.js';

// auth: 'none' = anyone, 'user' = signed in (an anonymous visitor counts), 'admin' = administrators, 'system' = the scheduler.
export async function runCallable(name, data, caller, store, { now = Date.now, id = newId, env = {} } = {}) {
  const key = Object.hasOwn(CALLABLES, name) ? name : Object.hasOwn(HANDLERS, name) ? name : '';
  const entry = CALLABLES[key] ?? HANDLERS[key];
  if (!entry) throw new CallableError('not-found', `Unknown function: ${name}`);
  if (entry.auth === 'system') { if (caller?.system !== true) throw new CallableError('permission-denied', 'Only the scheduler may call this.'); }
  else if (entry.auth !== 'none') {
    if (!caller?.uid) throw new CallableError('unauthenticated', 'Sign in to continue.');
    if (entry.auth === 'admin' && caller.admin !== true) throw new CallableError('permission-denied', 'Administrator access is required.');
  }
  if (entry.run) return entry.run({ data, caller: caller ?? {}, store, env, now, id: () => id() });
  return mutate(store, ROOT_KEY, runSimple(entry, { data, caller, id: entry.args.includes('id') ? id() : undefined }), { now });
}
export { CallableError };

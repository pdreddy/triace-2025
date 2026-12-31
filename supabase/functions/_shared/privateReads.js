// The reads that are not public, with the rules of database.rules.json: a person sees their own data, an administrator sees everything
// (the rules grant admins read on the whole tournament tree), everyone else gets "permission-denied". Public data is read through public_state.
// `state` is the tournament document (traice2_0); `ladder` the ladder document (traice2_0/ladder). Paths are relative to the tournament root.
import { CallableError } from './callables.js';

const at = (node, parts) => parts.reduce((value, part) => (value && typeof value === 'object' && Object.hasOwn(value, part) ? value[part] : undefined), node);
const denied = () => new CallableError('permission-denied', 'You do not have access to that.');

export function readPrivate(path, caller, { state = {}, ladder = {} } = {}) {
  if (!caller?.uid) throw new CallableError('unauthenticated', 'Sign in to continue.');
  const parts = String(path).split('/').filter(Boolean), [head, key] = parts, rest = parts.slice(2), uid = caller.uid;
  if (parts.some(part => part === '__proto__' || part === 'constructor' || part === 'prototype')) throw denied();
  const read = () => (head === 'ladder' ? at(ladder, parts.slice(1)) : at(state, parts)) ?? null;
  if (caller.admin === true) return read();
  const owner = parts.length >= 2 && (
    (head === 'registrations' && (state.registrations?.[key]?.ownerUid === uid || state.registrations?.[key]?.owners?.[uid] === true))
    || (head === 'teamsByOwner' && key === uid)
    || (head === 'partnerPrivate' && state.partnerPrivate?.[key]?.ownerUid === uid)
    || (head === 'partnerByOwner' && key === uid));
  if (owner) return read();
  if (head === 'ladder') {                                         // a player reads their own ladder account, and the requests and notices of the player it links to
    const [section, a, b, c] = parts.slice(1);
    if (section === 'accounts' && a === uid) return read();
    if (section === 'private' && ['requests', 'notifications'].includes(b) && c && ladder.accounts?.[uid] === c) return read();
  }
  throw denied();
}

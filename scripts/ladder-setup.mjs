import { nameKey, createRegistry, resolveName } from '@pprc/core/pprc.js';
import { applyLadder } from '@ladder/core/engine.js';

// Who a roster name is, decided the same way the PPRC migration decides it: (1) a spelling settled in
// scripts/migration/name-decisions.json, (2) the exact name in pprcMaster/nameIndex, (3) name parts that fit exactly one
// PPRC player ("Dinesh Timmareddy" -> "Dinesh Reddy Timmareddy"). Two or more candidates is never a guess: left out.
export function matchRoster(roster, { index, players, decisions }) {
  const settled = new Map(Object.entries(decisions || {}).filter(([k, v]) => typeof v === 'string' && !k.includes('::')).map(([k, v]) => [nameKey(k), v]));
  const usable = id => { const r = id && players?.[id]; return r?.name && !r.mergedInto && !r.retired ? r : null; };
  const registry = createRegistry(Object.entries(players || {}).filter(([id]) => usable(id)).map(([id, r]) => ({ id, name: r.name })));
  const resolved = [], missing = [];
  for (const person of roster) {
    const name = settled.get(person.key) || person.name;
    let playerId = usable(index?.[nameKey(name)]) ? index[nameKey(name)] : null, how = name === person.name ? 'exact' : 'name decision', candidates = [];
    if (!playerId) { const found = resolveName(registry, name); playerId = found.id; how = found.how; candidates = found.candidates; }
    if (!playerId) { missing.push({ name: person.name, candidates: candidates.map(id => players[id].name) }); continue; }
    const record = players[playerId], utr = Number.isFinite(record.seed?.singles) ? record.seed.singles : null;
    if (!resolved.some(r => r.playerId === playerId)) resolved.push({ playerId, name: record.name, utr: utr ?? person.rating, flagged: utr === null, from: person.name, how, verified: true });   // everyone in the results file has played the Ladder
  }
  return { resolved, missing };
}

// Pure: the season this roster produces. `resolved` = [{ playerId, name, utr, flagged }].
export function planSeason(resolved, { seasonId, title, now, existing = null }) {
  const organizer = { uid: 'ladder_setup_script', admin: true }; let state = existing || {}, n = 0;
  const step = payload => { state = applyLadder(state, { seasonId, ...payload }, organizer, { now, id: `setup_${seasonId.replaceAll('-', '_')}_${String(++n).padStart(3, '0')}` }).state; };
  step({ action: 'createSeason', name: title, reason: 'Season created from the Ladder 2026 roster (setup script)' });
  for (const p of resolved) step({ action: 'enroll', playerId: p.playerId, name: p.name, utr: p.utr, verified: p.verified === true, reason: 'Ladder 2026 roster (setup script)' });
  step({ action: 'seed', reason: 'Initial seeding from UTR (setup script)' });
  return JSON.parse(JSON.stringify(state));
}

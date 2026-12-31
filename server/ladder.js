import { applyLadder, isKey } from '@ladder/core/engine.js';
import { document, save } from './database.js';
import { fail, id } from './auth.js';
import { readPublic } from './ratings.js';

const key = 'traice2_0/ladder';
export async function ladderAction(db, payload, session, demo) {
  if (!session || session.anonymous) fail(401, 'Sign in with your player account.');
  const state = await document(db, key, true);
  const { action, playerId, seasonId } = payload;
  if (['enroll', 'syncPlayers', 'link'].includes(action) && !session.admin)
    fail(403, 'Organizer access is required.');
  if (action === 'enroll' || action === 'syncPlayers') {
    const players = await readPublic(db, 'pprcMaster/players');
    const ratings = await readPublic(db, 'pprcMaster/ratings');
    const roster = demo ? (await import('../scripts/ladder-dev-fixtures.mjs')).DEMO_ROSTER : {};
    const details = (pid) => {
      const p = players?.[pid],
        rating = ratings?.[pid];
      if (!p) return Object.hasOwn(roster, pid) ? roster[pid] : null;
      if (!p.name || p.retired || p.mergedInto) return null;
      const utr = p.seed?.singles;
      return {
        name: p.name,
        utr: Number.isFinite(utr) && utr >= 0 && utr <= 16.5 ? utr : null,
        verified:
          (rating?.played?.singles || 0) +
            (rating?.played?.doubles || 0) +
            (rating?.wins || 0) +
            (rating?.losses || 0) >
          0,
      };
    };
    if (action === 'enroll') {
      if (!isKey(playerId) || !details(playerId)) fail(400, 'Choose a current player from the PPRC list.');
      Object.assign(payload, details(playerId));
    } else {
      const ids = Object.keys(state.public?.[seasonId]?.players || {});
      payload.players = Object.fromEntries(ids.map((pid) => [pid, details(pid)]).filter(([, value]) => value));
    }
  }
  if (
    action === 'link' &&
    !(await db.query('select uid from club_private.accounts where uid=$1', [payload.uid])).rows.length
  )
    fail(400, 'Choose an existing sign-in account.');
  const out = applyLadder(
    state,
    payload,
    { uid: session.uid, admin: session.admin },
    { now: Date.now(), id: id() },
  );
  if (action === 'enroll') {
    const { rows } = await db.query('select uid from club_private.player_links where player_id=$1', [playerId]);
    const uid = rows[0]?.uid;
    if (uid && !out.state.accounts?.[uid] && !Object.values(out.state.accounts || {}).includes(playerId)) {
      out.state = applyLadder(
        out.state,
        { action: 'link', uid, playerId, reason: 'Linked player account' },
        { uid: session.uid, admin: true },
        { now: Date.now(), id: id() },
      ).state;
    }
  }
  await save(db, key, out.state);
  return out.result;
}

export async function sweep(db) {
  let state = await document(db, key, true);
  for (const [seasonId, season] of Object.entries(state.index?.seasons || {})) {
    if (season.status === 'active')
      state = applyLadder(
        state,
        { action: 'sweep', seasonId },
        { uid: 'system', system: true },
        { now: Date.now(), id: id() },
      ).state;
  }
  await save(db, key, state);
}

import { randomInt } from 'node:crypto';
import { id, setAccount, fail } from './auth.js';
import { readPublic } from './ratings.js';
import { teamIds } from '../triace/core/teams.js';
import { document, save } from './database.js';
import { applyLadder } from '@ladder/core/engine.js';

async function linkEnrolledPlayer(db, uid, playerId) {
  let state = await document(db, 'traice2_0/ladder', true);
  const current = state.accounts?.[uid];
  if (Object.entries(state.accounts || {}).some(([otherUid, otherPlayer]) => otherUid !== uid && otherPlayer === playerId)) {
    fail(409, 'That player is already linked to another account. Unlink it first.');
  }
  const enrolled = Object.values(state.public || {}).some((season) => season.players?.[playerId]);
  if (current && current !== playerId) {
    const out = applyLadder(
      state,
      { action: 'unlink', uid, reason: 'Profile updated by organizer' },
      { uid: 'system', admin: true },
      { now: Date.now(), id: id() },
    );
    state = out.state;
  }
  if (enrolled && state.accounts?.[uid] !== playerId) {
    const out = applyLadder(
      state,
      { action: 'link', uid, playerId, reason: 'Linked by organizer' },
      { uid: 'system', admin: true },
      { now: Date.now(), id: id() },
    );
    state = out.state;
  }
  if (state.accounts?.[uid] !== current) await save(db, 'traice2_0/ladder', state);
}

function generatePassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

export async function managePlayers(db, payload, actor) {
  if (!actor?.admin) fail(403, 'Administrator access is required.');
  if (payload.action === 'list') {
    const { rows } =
      await db.query(`select a.uid,a.username,a.role,coalesce(l.player_id,s.state->'accounts'->>a.uid) as "playerId",l.triace_team as "triaceTeam"
      from club_private.accounts a left join club_private.player_links l on l.uid=a.uid
      left join app_state s on s.key='traice2_0/ladder'
      where a.role in ('player','captain') order by a.role,a.username`);
    return { players: rows };
  }
  if (payload.action === 'reset' || payload.action === 'remove') {
    const {
      rows: [account],
    } = await db.query(
      "select uid,username from club_private.accounts where uid=$1 and role='player' for update",
      [payload.uid],
    );
    if (!account) fail(404, 'Player account not found.');
    if (payload.action === 'reset') {
      const password = generatePassword();
      await setAccount(db, account.uid, 'player', account.username, password);
      return { ...account, password };
    }
    const state = await document(db, 'traice2_0/ladder', true);
    if (state.accounts?.[account.uid]) {
      const out = applyLadder(
        state,
        { action: 'unlink', uid: account.uid, reason: 'Account removed by organizer' },
        { uid: actor.uid, admin: true },
        { now: Date.now(), id: id() },
      );
      await save(db, 'traice2_0/ladder', out.state);
    }
    await db.query('delete from club_private.sessions where uid=$1', [account.uid]);
    await db.query('delete from club_private.accounts where uid=$1', [account.uid]);
    return { uid: account.uid };
  }
  const playerId = String(payload.playerId || '');
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(playerId)) fail(400, 'Choose a player from the directory.');
  const player = await readPublic(db, `pprcMaster/players/${playerId}`);
  if (!player?.name || player.retired || player.mergedInto)
    fail(400, 'Choose a current player from the directory.');
  const triaceTeam = payload.triaceTeam || null;
  if (triaceTeam && !teamIds.includes(triaceTeam)) fail(400, 'Choose a valid TRIACE team.');
  if (payload.action === 'create') {
    const username = String(payload.username || '')
      .trim()
      .toLowerCase();
    if (!/^[a-z][a-z0-9._-]{2,30}$/.test(username))
      fail(400, 'Choose a username of 3–31 letters, numbers, dots, dashes or underscores.');
    const password = generatePassword();
    const uid = 'player_' + id();
    await setAccount(db, uid, 'player', username, password);
    await db.query('insert into club_private.player_links(uid,player_id,triace_team) values ($1,$2,$3)', [
      uid,
      playerId,
      triaceTeam,
    ]);
    await linkEnrolledPlayer(db, uid, playerId);
    return { uid, username, password };
  }
  if (payload.action === 'link') {
    const { rows } = await db.query("select uid from club_private.accounts where uid=$1 and role in ('player','captain')", [
      payload.uid,
    ]);
    if (!rows.length) fail(404, 'Player account not found.');
    await db.query(
      `insert into club_private.player_links(uid,player_id,triace_team) values ($1,$2,$3)
      on conflict(uid) do update set player_id=excluded.player_id,triace_team=excluded.triace_team,updated_at=now()`,
      [payload.uid, playerId, triaceTeam],
    );
    await linkEnrolledPlayer(db, payload.uid, playerId);
    return { uid: payload.uid };
  }
  fail(400, 'Unknown player account action.');
}

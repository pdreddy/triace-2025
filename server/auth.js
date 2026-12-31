import { createHash, randomBytes, randomInt, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { loginEmail, normalizePassword } from '@traice/core/captainLogin.js';
import { playerLoginEmail } from '@ladder/core/playerAccount.js';
import { adminEmail, validateAdminUsername, newAdminPassword, checkRemoval } from './admins.js';

const derive = promisify(scrypt);
const digest = (token) => createHash('sha256').update(token).digest('hex');
export const id = () => randomBytes(16).toString('hex');
export function fail(status, message) {
  throw Object.assign(new Error(message), { httpStatus: status });
}

export async function setAccount(db, uid, role, username, password) {
  const salt = id();
  const hash = await derive(role === 'captain' ? normalizePassword(password) : password, salt, 64);
  await db.query(
    `insert into club_private.accounts(uid,role,username,salt,password_hash)
    values ($1,$2,$3,$4,$5) on conflict(uid) do update set salt=excluded.salt,password_hash=excluded.password_hash`,
    [uid, role, username, salt, hash.toString('hex')],
  );
  await db.query('delete from club_private.sessions where uid=$1', [uid]);
}

function identity({ uid, role, username }) {
  if (!role) return { uid, anonymous: true, admin: false };
  const email = { admin: adminEmail, player: playerLoginEmail, captain: loginEmail }[role](username);
  return { uid, email, anonymous: false, admin: role === 'admin', [role]: true };
}

export async function getSession(db, token) {
  if (!token) return null;
  const { rows } = await db.query(
    `select s.uid, a.role, a.username from club_private.sessions s
    left join club_private.accounts a using(uid) where digest=$1 and expires>now() for share of s`,
    [digest(token)],
  );
  if (!rows.length) return null;
  const user = identity(rows[0]);
  if (!user.anonymous) {
    const { rows: links } = await db.query(
      `select coalesce(l.player_id, a.state->'accounts'->>$1) as player_id
      from app_state a left join club_private.player_links l on l.uid=$1
      where a.key='traice2_0/ladder'`,
      [user.uid],
    );
    if (links[0]?.player_id) user.playerId = links[0].player_id;
  }
  return user;
}

export async function rotate(db, token, account = { uid: 'guest_' + id() }) {
  if (token) await db.query('delete from club_private.sessions where digest=$1', [digest(token)]);
  const next = randomBytes(32).toString('hex');
  await db.query('insert into club_private.sessions(digest,uid) values ($1,$2)', [digest(next), account.uid]);
  return { cookie: next, body: identity(account) };
}

export async function login(db, token, role, payload, ip) {
  const username = String(payload.username || '')
    .trim()
    .toLowerCase()
    .replace(/@traice\.local$/, '');
  const bucket = digest(role + ':' + ip);
  const {
    rows: [rate],
  } = await db.query(
    `insert into club_private.attempts as t values ($1,1,now()+interval '1 minute')
    on conflict(bucket) do update set attempts=case when t.expires<now() then 1 else t.attempts+1 end,
    expires=case when t.expires<now() then excluded.expires else t.expires end returning attempts`,
    [bucket],
  );
  // Return failures normally so the rate limit is committed.
  if (rate.attempts > 10) return { status: 429, body: { error: 'Too many attempts. Wait one minute.' } };
  const {
    rows: [user],
  } = await db.query('select * from club_private.accounts where role=$1 and username=$2 for share', [
    role,
    username,
  ]);
  const password = String(payload.password || '');
  const hash = await derive(role === 'captain' ? normalizePassword(password) : password, user?.salt || id(), 64);
  if (!user || !timingSafeEqual(hash, Buffer.from(user.password_hash, 'hex'))) {
    return {
      status: 401,
      body: { error: role === 'admin' ? 'Invalid credentials.' : 'Wrong username or password.' },
    };
  }
  await db.query('delete from club_private.attempts where bucket=$1', [bucket]);
  return rotate(db, token, user);
}

export async function changePassword(db, token, session, input) {
  if (!session || session.anonymous) fail(401, 'Sign in before changing your password.');
  const {
    rows: [account],
  } = await db.query('select * from club_private.accounts where uid=$1 for update', [session.uid]);
  if (!account) fail(401, 'Your account is no longer available.');
  const bucket = digest('password-change:' + account.uid);
  const {
    rows: [rate],
  } = await db.query(
    `insert into club_private.attempts as t values ($1,1,now()+interval '1 minute')
    on conflict(bucket) do update set attempts=case when t.expires<now() then 1 else t.attempts+1 end,
    expires=case when t.expires<now() then excluded.expires else t.expires end returning attempts`,
    [bucket],
  );
  if (rate.attempts > 10) return { status: 429, body: { error: 'Too many attempts. Wait one minute.' } };
  const old = String(input.currentPassword || '');
  const checked = await derive(account.role === 'captain' ? normalizePassword(old) : old, account.salt, 64);
  if (!timingSafeEqual(checked, Buffer.from(account.password_hash, 'hex')))
    return { status: 401, body: { error: 'Current password is incorrect.' } };
  const next = String(input.newPassword || '');
  const normalized = account.role === 'captain' ? normalizePassword(next) : next;
  if (normalized.length < 12 || normalized.length > 128)
    fail(400, 'Use a password between 12 and 128 characters.');
  await setAccount(db, account.uid, account.role, account.username, next);
  await db.query('delete from club_private.attempts where bucket=$1', [bucket]);
  return rotate(db, token, account);
}

export async function manageAdmins(db, endpoint, payload, actor) {
  const { rows } = await db.query(
    "select uid,username from club_private.accounts where role='admin' order by uid for update",
  );
  const admins = rows
    .sort((a, b) => Number(b.uid === actor) - Number(a.uid === actor))
    .map((a) => ({ ...a, email: adminEmail(a.username), you: actor === a.uid }));
  if (endpoint === '/admins') return { admins };
  const existing = admins.find((a) => a.uid === payload.uid);
  if (endpoint === '/admin-remove') {
    checkRemoval(admins, payload.uid, actor);
    await db.query('delete from club_private.sessions where uid=$1', [payload.uid]);
    await db.query('delete from club_private.accounts where uid=$1', [payload.uid]);
    return { uid: payload.uid };
  }
  if (endpoint !== '/admin-create' && endpoint !== '/admin-reset') fail(404, 'Unknown action.');
  if (endpoint === '/admin-reset' && !existing) fail(400, 'Unknown administrator.');
  const username = endpoint === '/admin-create' ? validateAdminUsername(payload.username) : existing.username;
  const uid = endpoint === '/admin-create' ? 'admin_' + id() : existing.uid;
  const password = newAdminPassword(randomInt);
  await setAccount(db, uid, 'admin', username, password);
  return { uid, username, password };
}

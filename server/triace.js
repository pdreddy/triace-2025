import { createHash, randomBytes } from 'node:crypto';
import { document, save } from './database.js';
import { getSession } from './auth.js';
import { teamIds } from '../triace/core/teams.js';
import { json, fail, failure } from '../triace/server/http.js';
import fixtures from '../triace/server/routes/fixtures.js';
import results from '../triace/server/routes/results.js';
import playoffs from '../triace/server/routes/playoffs.js';
import season, { seasonView } from '../triace/server/routes/season.js';
import teams from '../triace/server/routes/teams.js';

const routes = new Map(Object.entries({ ...fixtures, ...results, ...playoffs, ...season, ...teams }));
export const roles = ['ADMIN', ...teamIds];
const digest = (value) => createHash('sha256').update(value).digest('hex');
export async function issueCode(db, role, code = randomBytes(16).toString('hex')) {
  if (!roles.includes(role)) throw Error('Unknown TriAce team');
  await db.query('delete from club_private.season_codes where role=$1', [role]);
  await db.query('insert into club_private.season_codes values($1,$2)', [role, digest(code.toUpperCase())]);
  return code;
}

async function handle(db, req, secure) {
  const { method, headers, body: input } = req;
  const [, name, raw, extra] = new URL(req.originalUrl, 'http://local').pathname
    .slice('/api/triace'.length)
    .split('/');
  const id = raw && decodeURIComponent(raw);
  if (extra !== undefined || (raw !== undefined && !/^[\w. -]{1,100}$/.test(id)))
    throw fail(404, 'Unknown address');
  const cookie = /(?:^|;\s*)triace_season=([a-f0-9]{64})/.exec(headers.cookie || '')?.[1];
  const token = digest(cookie || '');
  const current =
    cookie &&
    (
      await db.query('select role from club_private.season_sessions where digest=$1 and expires>now() for share', [
        token,
      ])
    ).rows[0];
  const clubToken = /(?:^|;\s*)traice_session=([a-f0-9]{64})(?:;|$)/.exec(headers.cookie || '')?.[1];
  const clubUser = await getSession(db, clubToken);
  let linkedRole = clubUser?.admin ? 'ADMIN' : null;
  if ((clubUser?.player || clubUser?.captain) && !linkedRole) {
    const { rows } = await db.query('select triace_team from club_private.player_links where uid=$1', [
      clubUser.uid,
    ]);
    linkedRole = rows[0]?.triace_team || null;
  }
  const role = current?.role || linkedRole;
  if (name === 'session' && !id) {
    if (method === 'GET') return json({ role: role ?? null });
    if (!['POST', 'DELETE'].includes(method)) throw fail(405, 'Method not allowed.');
    let next = '',
      account = null;
    if (method === 'POST') {
      const bucket = digest('triace:' + req.socket.remoteAddress);
      const {
        rows: [rate],
      } = await db.query(
        `insert into club_private.attempts as t values($1,1,now()+interval '1 minute')
        on conflict(bucket) do update set attempts=case when t.expires<now() then 1 else t.attempts+1 end,
        expires=case when t.expires<now() then excluded.expires else t.expires end returning attempts`,
        [bucket],
      );
      if (rate.attempts > 10) return failure(fail(429, 'Please wait one minute before trying again.'));
      const code = digest(
        String(input.code || '')
          .trim()
          .toUpperCase(),
      );
      account = (await db.query('select role from club_private.season_codes where digest=$1 for share', [code]))
        .rows[0]?.role;
      if (!account) return failure(fail(403, 'That password is not right.'));
      await db.query('delete from club_private.attempts where bucket=$1', [bucket]);
      next = randomBytes(32).toString('hex');
      await db.query('insert into club_private.season_sessions(digest,role) values($1,$2)', [
        digest(next),
        account,
      ]);
    }
    if (cookie) await db.query('delete from club_private.season_sessions where digest=$1', [token]);
    const seasonCookie =
      'triace_season=' +
      next +
      '; HttpOnly; Path=/api/triace; SameSite=Strict; Max-Age=' +
      (next ? 43200 : 0) +
      (secure ? '; Secure' : '');
    if (method === 'DELETE' && clubToken) {
      await db.query('delete from club_private.sessions where digest=$1', [digest(clubToken)]);
      return json(
        { role: null },
        {
          'Set-Cookie': [
            seasonCookie,
            'traice_session=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0' + (secure ? '; Secure' : ''),
          ],
        },
      );
    }
    return json({ role: account }, { 'Set-Cookie': seasonCookie });
  }
  const route = routes.get(method + ' /' + name + (id ? '/:id' : ''));
  if (!route) throw fail(404, 'Unknown address');
  const data = await document(db, 'triace2026', method !== 'GET');
  const store = {
    read: () => data,
    write(path, value) {
      const [group, key, field] = path.split('/');
      const table = (data[group] ??= {});
      if (field) (table[key] ??= {})[field] = value;
      else table[key] = value;
    },
  };
  const result = await route({
    store,
    role,
    id,
    input,
    headers,
    save: (table, change) => {
      data[table] = change(data[table] ?? {});
    },
  });
  if (method === 'GET') return result;
  await save(db, 'triace2026', data);
  return json({ ...result, season: seasonView(data) });
}

export async function triaceRequest(store, req, res, origin) {
  let result;
  try {
    result = await store.transaction((db) => handle(db, req, origin.startsWith('https:')));
  } catch (error) {
    result = failure(error.status ? error : fail(500, 'The season could not be loaded or saved.'));
  }
  if (!result.headers['Content-Type'] && result.body) result.headers['Content-Type'] = 'text/plain; charset=utf-8';
  res.writeHead(result.status, result.headers);
  res.end(result.body);
}

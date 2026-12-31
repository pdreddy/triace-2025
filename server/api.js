import { triaceRequest } from './triace.js';
import { readKoc, manageKoc } from './koc.js';
import { managePlayers } from './players.js';
import express from 'express';
import { publicState, isOwner } from '@traice/core/tournament.js';
import { document, save } from './database.js';
import { getSession, login, rotate, changePassword, manageAdmins, fail } from './auth.js';
import { ladderAction } from './ladder.js';
import { writeTournament } from './tournament.js';
import { readPublic, syncRatings } from './ratings.js';

const roles = new Map([
  ['/login', 'admin'],
  ['/captain-login', 'captain'],
  ['/player-login', 'player'],
]);

async function read(db, url, session) {
  const endpoint = url.pathname;
  if (endpoint === '/health') {
    const { rows } = await db.query("select revision from app_state where key='traice2_0'");
    if (!rows.length) fail(503, 'Initialize the tournament database.');
    return { ok: true };
  }
  if (endpoint === '/koc') return readKoc(db);
  if (endpoint === '/profile')
    return (await db.query('select player_profile($1) as profile', [url.searchParams.get('id')])).rows[0].profile;
  if (endpoint === '/ladder') {
    const parts = (url.searchParams.get('path') || '').split('/').filter(Boolean);
    const ladder = await document(db, 'traice2_0/ladder');
    const mine = session && ladder.accounts?.[session.uid];
    const allowed =
      session?.admin ||
      ['index', 'public'].includes(parts[0]) ||
      (parts[0] === 'accounts' && parts.length === 2 && parts[1] === session?.uid) ||
      (parts[0] === 'private' && ['requests', 'notifications'].includes(parts[2]) && mine && parts[3] === mine);
    if (!allowed) fail(403, 'You cannot read that ladder data.');
    return parts.reduce(
      (node, key) => (node && typeof node === 'object' && Object.hasOwn(node, key) ? node[key] : null),
      ladder,
    );
  }
  const state = await document(db, 'traice2_0');
  if (endpoint === '/public')
    return { ...publicState(state), season1: state.season1, ladderPractice: state.groupAPractice };
  if (endpoint === '/my-registration') {
    const team = state.registrations?.[url.searchParams.get('teamId')];
    if (team && session && (session.admin || isOwner(team, session.uid))) return team;
    fail(403, 'Only this team’s captain can read it.');
  }
  if (endpoint === '/my-teams') return session ? state.teamsByOwner?.[session.uid] || {} : {};
  if (endpoint === '/partner-mine')
    return session
      ? Object.fromEntries(
          Object.entries(state.partnerPrivate || {}).filter(([, secret]) => secret.ownerUid === session.uid),
        )
      : {};
  if (!session?.admin) fail(403, 'Administrator access is required.');
  if (endpoint === '/registrations') return state.registrations || {};
  if (endpoint === '/group-roster-drafts') return state.groupRosterDrafts || {};
  fail(404, 'Unknown endpoint.');
}

async function dispatch(db, req, demo) {
  const url = new URL(req.originalUrl, 'http://local');
  if (url.pathname.startsWith('/pprc-db/') && req.method === 'GET') {
    return { body: await readPublic(db, decodeURIComponent(url.pathname.slice(9)).replace(/\.json$/, '')) };
  }
  url.pathname = url.pathname.slice(4);
  const endpoint = url.pathname;
  const token = /(?:^|;\s*)traice_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const payload = req.body;
  if (req.method === 'POST' && roles.has(endpoint))
    return login(db, token, roles.get(endpoint), payload, req.socket.remoteAddress);
  let session = await getSession(db, token);
  if (demo && session?.uid.startsWith('demo_ladder_demo_'))
    session = { uid: session.uid, player: true, anonymous: false, admin: false };
  if (req.method === 'GET') {
    if (endpoint === '/session') return session ? { body: session } : rotate(db, token);
    return { body: await read(db, url, session) };
  }
  if (endpoint === '/koc') {
    await manageKoc(db, payload, session);
    return { body: await readKoc(db) };
  }
  if (endpoint === '/logout') return rotate(db, token);
  if (endpoint === '/change-password') return changePassword(db, token, session, payload);
  if (demo && endpoint.startsWith('/ladder-demo-')) {
    const { DEMO_ROSTER, demoUid, seedDemoLadder } = await import('../scripts/ladder-dev-fixtures.mjs');
    const key = 'traice2_0/ladder';
    const ladder = await document(db, key, true);
    if (endpoint === '/ladder-demo-seed' && session?.admin) {
      await save(db, key, seedDemoLadder(ladder, Date.now()));
      return { body: { ok: true } };
    }
    if (endpoint === '/ladder-demo-login' && Object.hasOwn(DEMO_ROSTER, payload.playerId)) {
      const uid = demoUid(payload.playerId);
      if (ladder.accounts?.[uid] === payload.playerId)
        return rotate(db, token, { uid, role: 'player', username: payload.playerId });
    }
    fail(403, 'Seed the local ladder first.');
  }
  if (endpoint === '/ladder-action') return { body: await ladderAction(db, payload, session, demo) };
  if (endpoint === '/player-accounts') return { body: await managePlayers(db, payload, session) };
  if (session?.admin && endpoint.startsWith('/admin')) {
    const body = await manageAdmins(db, endpoint, payload, session.uid);
    if (endpoint === '/admin-reset' && body.uid === session.uid) {
      // Reset invalidates every old session, including this one. Issue a
      // replacement to the administrator who made the authenticated request.
      const { cookie } = await rotate(db, token, { uid: body.uid, username: body.username, role: 'admin' });
      return { body, cookie };
    }
    return { body };
  }
  if (session?.admin && endpoint === '/sync-pprc-utr') return { body: await syncRatings(db, payload) };
  return { body: await writeTournament(db, endpoint, payload, session) };
}

export function createApi(store, { origin, demo = false } = {}) {
  const router = express.Router();
  const json = express.json({ limit: '2mb' });
  router.use(async (req, res, next) => {
    if (!/^\/(api|pprc-db)\//.test(req.url)) return next();
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (demo && !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host)) return res.writeHead(403).end('{}');
    const expected = origin || 'http://' + req.headers.host;
    const triace = req.url.startsWith('/api/triace/');
    try {
      if (req.method !== 'GET') {
        if (req.method !== 'POST' && !triace) fail(405, 'Method not allowed.');
        if (req.headers.origin && req.headers.origin !== expected)
          fail(403, 'Cross-origin requests are not accepted.');
        if (!/^application\/json(;|$)/i.test(req.headers['content-type'] || ''))
          fail(415, 'JSON content is required.');
        await new Promise((resolve, reject) => json(req, res, (error) => (error ? reject(error) : resolve())));
        if (!req.body || Array.isArray(req.body) || typeof req.body !== 'object')
          fail(400, 'Expected a JSON object.');
      }
      if (triace) return await triaceRequest(store, req, res, expected);
      const result = await store.transaction((db) => dispatch(db, req, demo));
      if (result.cookie)
        res.setHeader(
          'Set-Cookie',
          'traice_session=' +
            result.cookie +
            '; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800' +
            (expected.startsWith('https:') ? '; Secure' : ''),
        );
      res.statusCode = result.status || 200;
      res.end(JSON.stringify(result.body ?? null));
    } catch (error) {
      const validation = error.name === 'ValidationError';
      const duplicate = error.code === '23505';
      res.statusCode =
        error.httpStatus ||
        (validation
          ? 400
          : duplicate
            ? 409
            : error.type === 'entity.parse.failed'
              ? 400
              : error.type === 'entity.too.large'
                ? 413
                : 500);
      if (res.statusCode === 500)
        console.error('Database request failed', error.code || error.name, error.stack?.split('\n')[1]);
      res.end(
        JSON.stringify({
          error:
            error.httpStatus || validation
              ? error.message
              : duplicate
                ? error.constraint === 'player_links_player_id_key'
                  ? 'This player profile is already linked to another account.'
                  : 'That username is already in use.'
                : 'The request could not be completed.',
        }),
      );
    }
  });
  return router;
}

// The callables that do more than "apply one operation": accounts, backups, the ladder, the one-off setup ones. Each is { auth, run } where
// run({ data, caller, store, env, now, id }) returns the result or throws CallableError. Same behaviour as functions/index.js, function by function.
//   env.authAdmin  account management (authAdmin.js)       env.readPublic(path)  a pprcMaster node       env.takeBackup()  the backup snapshot
//   env.writePprc(nodes)  replaces whole pprcMaster nodes
import { applyLadder, isKey as isLadderKey } from '@ladder/core/engine.js';
import { runRegistration } from '@traice/core/registerFlow.js';
import { usernameAttempt, newPassword, loginNames, captainUid, loginEmail } from '@traice/core/captainLogin.js';
import { checkKocOps, checkKocRead, checkOwnership } from './kocAccess.js';
import { unclaimOps } from '@pprc/core/kocEconomy.js';
import { applyPlaceBet, applySettle, lineupPlan, emptyEconomy, applyIncreaseBet, applyChangePick, applyDaily, applyRedeem } from '@pprc/core/kocEconomy.js';
import { validRoles, rolesOf, canOrganise } from '@pprc/core/roles.js';
import { adminEmail, adminUsername, validateAdminUsername, newAdminPassword, checkRemoval } from '@traice/core/admins.js';
import { applyRegistration, bootstrapState } from '@traice/core/tournament.js';
import { applyWithdrawTeam, applySetCaptainLogin } from '@traice/core/league.js';
import { validateLegacySeason } from '@traice/core/legacy.js';
import { CallableError, ROOT_KEY, mutate } from './callables.js';
import { AccountError, uidOf } from './authAdmin.js';
import { applyUtrUpdates, validateUtrUpdates } from '@pprc/core/pprcSync.js';
import { readPrivate } from './privateReads.js';

export const LADDER_KEY = `${ROOT_KEY}/ladder`;
export const KOC_ECONOMY_KEY = 'koc/economy';
const TEAM_ID = /^[a-zA-Z0-9_-]{16,80}$/;
const refuse = (fn) => { try { return fn(); } catch (error) { throw new CallableError('failed-precondition', error.message); } };
const pick = max => crypto.getRandomValues(new Uint32Array(1))[0] % max;          // unbiased enough for a 31-letter alphabet; never Math.random
const randomDigit = max => pick(max);
const read = async (store, key) => (await store.get(key)).state ?? {};
const need = (env, name) => { if (!env?.[name]) throw new CallableError('internal', 'This server is not fully set up.'); return env[name]; };

// ---- captain accounts (the login created with a registration) ----
// The account's uid is derived from the team, so a retry finds it. A taken username gets a number (arjuraj, arjuraj2, ...).
async function createCaptainAccount(authAdmin, uid, names, password = newPassword(names, randomDigit)) {
  if (await authAdmin.findByUid(uid)) throw Object.assign(new Error('exists'), { code: 'auth/uid-already-exists' });
  for (let attempt = 0; attempt < 12; attempt++) {
    const username = usernameAttempt(names, attempt);
    try { await authAdmin.create({ email: loginEmail(username), password, legacyUid: uid, displayName: `${username} (captain)` }); return { username, password }; }
    catch (error) { if (error.code !== 'email-exists') throw error; }
  }
  throw new CallableError('aborted', 'Could not create a login. Please retry.');
}
const removeAccount = async (authAdmin, uid) => { const user = await authAdmin.findByUid(uid).catch(() => null); if (user) await authAdmin.remove(user.id).catch(() => {}); };

const adminList = async authAdmin => (await authAdmin.list()).filter(user => user.app_metadata?.admin === true && !user.banned_until)
  .map(user => ({ id: user.id, uid: uidOf(user), email: user.email || '', username: adminUsername(user.email), createdAt: Date.parse(user.created_at) || null, lastSignIn: Date.parse(user.last_sign_in_at) || null }))
  .sort((a, b) => a.username.localeCompare(b.username));
const chosenAdmin = (data) => { const uid = data?.uid; if (typeof uid !== 'string' || !uid || uid.length > 128) throw new CallableError('invalid-argument', 'Choose an admin.'); return uid; };

// A wallet action by the signed-in person on their own wallet: the pure function runs in one transaction, its refusals become the screens' error codes.
const wallet = apply => async ({ data, caller, store, now }) => {
  if (caller.anonymous) throw new CallableError('permission-denied', 'Sign in first.');
  const op = (state, ctx) => { try { return apply(state, { ...(data && typeof data === 'object' ? data : {}), uid: caller.uid }, ctx.now); } catch (error) { throw error?.code ? new CallableError(error.code, error.message) : error; } };
  return mutate(store, KOC_ECONOMY_KEY, op, { now });
};

// What KOC's Cloud Functions did when data changed: a result settles the bets on it, a lineup change is checked and may reveal both lineups.
async function kocTriggers(ops, { env, store, now }) {
  if (!env.readKoc) return;
  const at = (typeof now === 'function' ? now() : Date.now()), matches = new Set(), lineups = new Map();
  for (const { path } of ops) {
    const [, root, a, b] = path.split('/');
    if (root === 'matches' && a) matches.add(a);
    if (root === 'lineupSubmissions' && a && b) lineups.set(`${a}/${b}`, [a, b]);
  }
  for (const id of matches) {
    const match = await env.readKoc(`koc_s3/matches/${id}`);
    if (match) await mutate(store, KOC_ECONOMY_KEY, (state, ctx) => { const out = applySettle(state, id, match, ctx.now); return { state: out.state, result: out.settled }; }, { now });
  }
  for (const [scheduleId, teamId] of lineups.values()) {
    const [after, fixture, teams, submissions] = await Promise.all([`lineupSubmissions/${scheduleId}/${teamId}`, `schedule/${scheduleId}`, 'teams', `lineupSubmissions/${scheduleId}`].map(p => env.readKoc(`koc_s3/${p}`)));
    const plan = lineupPlan({ scheduleId, teamId, after, read: { fixture, teams: teams ?? {}, submissions: submissions ?? {} }, now: at });
    if (plan.length) await env.writeKoc(plan);
  }
}

// ---- ladder ----
const pprcVerified = rating => ((rating?.played?.singles || 0) + (rating?.played?.doubles || 0) + (rating?.wins || 0) + (rating?.losses || 0)) > 0;
const pprcUtr = player => (Number.isFinite(player?.seed?.singles) && player.seed.singles >= 0 && player.seed.singles <= 16.5 ? player.seed.singles : null);
const ladderMutate = (store, payload, actor, id, now) => mutate(store, LADDER_KEY, (state, ctx) => { const out = applyLadder(state, payload, actor, { now: ctx.now, id }); return { state: JSON.parse(JSON.stringify(out.state)), result: out.result }; }, { now });

export const HANDLERS = {
  healthCheck: { auth: 'none', run: async () => ({ ok: true, service: 'traice' }) },

  bootstrapTournament: { auth: 'none', run: async ({ store, now }) => {
    if ((await read(store, ROOT_KEY)).settings) return { created: false };          // a public call must not write once it is set up
    return mutate(store, ROOT_KEY, state => bootstrapState(state), { now });
  } },

  importSeason1: { auth: 'admin', run: async ({ data, store, now }) => {
    refuse(() => validateLegacySeason(data?.season));
    return mutate(store, ROOT_KEY, state => {
      const existing = state.season1;
      // Defence in depth: only ever replace a previous Season 1 import, never other data that happens to sit there.
      if (existing != null && !(existing.id === 's1' && existing.legacy === true)) throw new CallableError('failed-precondition', 'The database already has other data where Season 1 goes.');
      return { state: { ...state, season1: data.season }, result: { path: 'season1' } };
    }, { now });
  } },

  groupRosterDrafts: { auth: 'admin', run: async ({ store }) => (await read(store, ROOT_KEY)).groupRosterDrafts || {} },

  registerTeam: { auth: 'user', run: async ({ data, caller, store, env, now }) => {
    const teamId = data?.teamId, authAdmin = need(env, 'authAdmin');
    if (typeof teamId !== 'string' || !TEAM_ID.test(teamId)) throw new CallableError('failed-precondition', 'Invalid registration identifier.');
    return runRegistration({
      teamId, names: loginNames(data),
      createAccount: (uid, names) => createCaptainAccount(authAdmin, uid, names),
      deleteAccount: uid => removeAccount(authAdmin, uid),
      register: login => mutate(store, ROOT_KEY, (state, ctx) => applyRegistration(state, data, caller.uid, ctx.now, login), { now }),
      log: error => console.error('Captain login provisioning needs reconciliation', { code: error?.code })
    });
  } },

  withdrawTeam: { auth: 'user', run: async ({ data, caller, store, env, now }) => {
    const result = await mutate(store, ROOT_KEY, (state, ctx) => applyWithdrawTeam(state, data, caller.uid, caller.admin === true, ctx.now), { now });
    await removeAccount(need(env, 'authAdmin'), captainUid(result.teamId));       // the team is gone, so is its login
    return result;
  } },

  // Admin: a new password for a team's captain (and the old sessions ended). Returned once, never stored.
  resetCaptainLogin: { auth: 'admin', run: async ({ data, store, env, now }) => {
    const authAdmin = need(env, 'authAdmin'), teamId = data?.teamId;
    if (typeof teamId !== 'string' || !TEAM_ID.test(teamId)) throw new CallableError('invalid-argument', 'Choose a team.');
    const record = (await read(store, ROOT_KEY)).registrations?.[teamId];
    if (!record) throw new CallableError('not-found', 'That team no longer exists.');
    const names = loginNames(record), uid = captainUid(teamId), password = newPassword(names, randomDigit);
    let username = record.captainUsername;
    const user = username ? await authAdmin.findByUid(uid) : null;
    if (user) { await authAdmin.setPassword(user.id, password); await authAdmin.endSessions(user.id); }
    else {                                                                          // the team has no login yet, or it was removed
      if (username) await removeAccount(authAdmin, uid);
      ({ username } = await createCaptainAccount(authAdmin, uid, names, password).catch(error => { if (error.code === 'auth/uid-already-exists') throw new CallableError('aborted', 'Please retry.'); throw error; }));
      await mutate(store, ROOT_KEY, state => applySetCaptainLogin(state, { teamId, uid, username }), { now });
    }
    return { teamId, username, password };
  } },

  // ---- administrators ----
  listAdmins: { auth: 'admin', run: async ({ caller, env }) => ({ admins: (await adminList(need(env, 'authAdmin'))).map(({ id, ...a }) => ({ ...a, you: a.uid === caller.uid })) }) },

  createAdmin: { auth: 'admin', run: async ({ data, env }) => {
    const authAdmin = need(env, 'authAdmin'), username = refuse(() => validateAdminUsername(data?.username)), password = newAdminPassword(pick);
    try { const user = await authAdmin.create({ email: adminEmail(username), password, admin: true, displayName: `${username} (admin)` }); return { uid: uidOf(user), username, password }; }
    catch (error) {
      if (error instanceof AccountError && error.code === 'email-exists') throw new CallableError('failed-precondition', `“${username}” already has an account. Choose another name.`);
      console.error('Admin creation failed', { code: error?.code }); throw new CallableError('internal', 'Could not create the admin. Please retry.');
    }
  } },

  resetAdminPassword: { auth: 'admin', run: async ({ data, env }) => {
    const authAdmin = need(env, 'authAdmin'), uid = chosenAdmin(data), admin = (await adminList(authAdmin)).find(a => a.uid === uid);
    if (!admin) throw new CallableError('not-found', 'That person is not an administrator.');
    const password = newAdminPassword(pick);
    await authAdmin.setPassword(admin.id, password); await authAdmin.endSessions(admin.id);
    return { uid, username: admin.username, password };
  } },

  removeAdmin: { auth: 'admin', run: async ({ data, caller, env }) => {
    const authAdmin = need(env, 'authAdmin'), uid = chosenAdmin(data), admins = await adminList(authAdmin);
    refuse(() => checkRemoval(admins, uid, caller.uid));
    const target = admins.find(a => a.uid === uid);
    await authAdmin.setAdmin(target.id, false); await authAdmin.endSessions(target.id);   // auth.js reads the right live, so this is immediate
    return { uid };
  } },

  // KOC season writes (kocAccess.js says who may write what). Changes are applied together or not at all.
  kocWrite: { auth: 'user', run: async ({ data, caller, env, store, now }) => {
    if (caller.anonymous) throw new CallableError('permission-denied', 'Sign in to change KOC data.');
    let ops;
    const who = { uid: caller.uid, roles: caller.roles ?? (caller.admin ? ['admin'] : []), kocTeamId: caller.kocTeamId, anonymous: caller.anonymous };
    try { ops = checkKocOps(data?.ops, who); await checkOwnership(ops, who, path => need(env, 'readKocPrivate')(path)); }
    catch (error) { throw new CallableError(error.code === 'permission-denied' ? 'permission-denied' : 'invalid-argument', error.message); }
    const written = await need(env, 'writeKoc')(ops);
    await kocTriggers(ops, { env, store, now });   // what KOC's Cloud Functions did on a database change
    return { written };
  } },

  // Reads of KOC accounts and players (the season data is read straight from the database; these are checked per person).
  kocRead: { auth: 'user', run: async ({ data, caller, env, store }) => {
    let path;
    try { path = checkKocRead(data?.path, { uid: caller.uid, roles: caller.roles ?? [], anonymous: caller.anonymous }); }
    catch (error) { throw new CallableError(error.code === 'permission-denied' ? 'permission-denied' : 'invalid-argument', error.message); }
    const season = /^(koc_s3|KOC2DB|KOC2DBPONEW)(\/|$)/.test(path), value = await need(env, season ? 'readKoc' : 'readKocPrivate')(path);
    const parts = path.split('/');
    if (parts[0] === 'masterPprcUsers' && parts[1]) {   // coins, XP, level, badges and the daily bonus live in the wallet, not in the account record
      const mine = ((await read(store, KOC_ECONOMY_KEY)).users ?? {})[parts[1]] ?? {}, own = { coins: mine.coins ?? 0, xp: mine.xp ?? 0, level: mine.level ?? 1, ...(mine.lastBonusAt ? { lastBonusAt: mine.lastBonusAt } : {}), ...(mine.badges ? { badges: mine.badges } : {}) };
      if (parts.length === 2) return { value: value === null && !Object.keys(mine).length ? null : { ...(value ?? {}), ...own } };
      if (parts.length === 3 && parts[2] in own) return { value: own[parts[2]] };
    }
    return { value };
  } },

  // The two KOC admin actions that used a shared password: now for admins and organiser:koc only.
  kocUnclaimPlayer: { auth: 'user', run: async ({ data, caller, env, now }) => {
    if (!canOrganise(caller.roles ?? (caller.admin ? ['admin'] : []), 'koc')) throw new CallableError('permission-denied', 'KOC organiser access is required.');
    const playerId = String(data?.playerId ?? '').trim(), read2 = need(env, 'readKocPrivate');
    if (!/^[A-Za-z0-9_.:@-]{1,128}$/.test(playerId)) throw new CallableError('invalid-argument', 'playerId is required.');
    const player = await read2(`players/${playerId}`);
    if (!player) throw new CallableError('not-found', 'Player not found.');
    const plan = unclaimOps({ playerId, player, claimed: await read2('claimedRosters') ?? {}, searchIndex: await read2('playerSearchIndex') ?? {}, now: (typeof now === 'function' ? now() : Date.now()), actor: caller.uid });
    await need(env, 'writeKoc')(plan.ops);
    return { ok: true, playerId, uid: plan.uid, freedName: plan.freedName };
  } },
  kocUpdateContact: { auth: 'user', run: async ({ data, caller, env, now }) => {
    if (!canOrganise(caller.roles ?? (caller.admin ? ['admin'] : []), 'koc')) throw new CallableError('permission-denied', 'KOC organiser access is required.');
    const uid = String(data?.uid ?? '').trim(), email = data?.email != null ? String(data.email).trim().toLowerCase() : '', phone = data?.phone != null ? String(data.phone).trim() : '';
    if (!/^[A-Za-z0-9_.:@-]{1,128}$/.test(uid)) throw new CallableError('invalid-argument', 'uid is required.');
    if (!email && !phone) throw new CallableError('invalid-argument', 'Provide an email or phone to update.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CallableError('invalid-argument', 'Invalid email address.');
    if (phone.length > 40) throw new CallableError('invalid-argument', 'Invalid phone number.');
    const at = (typeof now === 'function' ? now() : Date.now()), ops = [];
    if (email) {
      const authAdmin = need(env, 'authAdmin'), user = await authAdmin.findByUid(uid);
      if (!user) throw new CallableError('not-found', 'No account has that id.');
      try { await authAdmin.setEmail(user.id, email); } catch (error) { throw new CallableError(error instanceof AccountError && error.code === 'email-exists' ? 'already-exists' : 'internal', 'Could not change the e-mail. It may already be in use.'); }
      ops.push({ path: `masterPprcUsers/${uid}/email`, value: email }, { path: `masterPprcUsers/${uid}/emailVerified`, value: true });
    }
    if (phone) ops.push({ path: `masterPprcUsers/${uid}/phone`, value: phone });
    ops.push({ path: `masterPprcUsers/${uid}/updatedAt`, value: at }, { path: `koc_s3/auditLogs/-${at.toString(36)}${uid.slice(0, 6)}`, value: { actionType: 'AdminContactUpdated', targetType: 'player', targetId: uid, performedByUserId: caller.uid, performedByRole: 'organiser', newValue: { uid, email: email || null, phone: phone || null }, timestamp: at } });
    await need(env, 'writeKoc')(ops);
    return { ok: true, uid, email: email || null, phone: phone || null };
  } },

  // Coins: place a bet (server-authoritative, as the Cloud Function was) and read your own wallet. Needs a real account, not a visitor.
  kocPlaceBet: { auth: 'user', run: async ({ data, caller, env, store, now }) => {
    if (caller.anonymous) throw new CallableError('permission-denied', 'Sign in first.');
    const scheduleId = String(data?.scheduleId ?? '').trim(), readKoc = need(env, 'readKoc');
    if (!/^[A-Za-z0-9_.:@-]{1,128}$/.test(scheduleId)) throw new CallableError('invalid-argument', 'Pick a team.');
    const read1 = { fixture: await readKoc(`koc_s3/schedule/${scheduleId}`), teams: await readKoc('koc_s3/teams') };
    const bet = (state, ctx) => { try { return applyPlaceBet(state, { ...data, uid: caller.uid }, read1, ctx.now); } catch (error) { throw error?.code ? new CallableError(error.code, error.message) : error; } };
    return mutate(store, KOC_ECONOMY_KEY, bet, { now });
  } },
  kocWallet: { auth: 'user', run: async ({ caller, store }) => {
    const economy = { ...emptyEconomy(), ...await read(store, KOC_ECONOMY_KEY) };
    return { user: economy.users[caller.uid] ?? { coins: 0, xp: 0, level: 1 }, transactions: economy.transactions[caller.uid] ?? [], predictions: economy.predictions[caller.uid] ?? {}, redemptions: economy.redemptions?.[caller.uid] ?? {} };
  } },
  // Everyone's bets, for the public betting dashboard and leaderboard (Firebase let any signed-in visitor read them).
  kocAllPredictions: { auth: 'user', run: async ({ store }) => ({ predictions: (await read(store, KOC_ECONOMY_KEY)).predictions ?? {} }) },
  kocIncreaseBet: { auth: 'user', run: wallet(applyIncreaseBet) },
  kocChangePick: { auth: 'user', run: wallet(applyChangePick) },
  kocDailyBonus: { auth: 'user', run: wallet(applyDaily) },
  kocRedeem: { auth: 'user', run: wallet(applyRedeem) },

  // Every enabled account with its roles, for the roles screen. Never includes anything secret.
  listAccounts: { auth: 'admin', run: async ({ caller, env }) => ({ accounts: (await need(env, 'authAdmin').list()).filter(user => !user.banned_until && user.email)
    .map(user => ({ uid: uidOf(user), email: user.email, username: user.email.split('@')[0], roles: rolesOf(user), you: uidOf(user) === caller.uid }))
    .sort((a, b) => a.username.localeCompare(b.username)) }) },

  // Roles of any account (admin only). Taking admin away follows the same rules as removeAdmin: never from yourself, never from the last one.
  setRoles: { auth: 'admin', run: async ({ data, caller, env }) => {
    const authAdmin = need(env, 'authAdmin'), uid = chosenAdmin(data), roles = refuse(() => validRoles(data?.roles)), user = await authAdmin.findByUid(uid);
    if (!user) throw new CallableError('not-found', 'No account has that id.');
    if (rolesOf(user).includes('admin') && !roles.includes('admin')) { const admins = await adminList(authAdmin); refuse(() => checkRemoval(admins, uid, caller.uid)); }
    await authAdmin.setRoles(user.id, roles);
    return { uid, roles };
  } },

  // The reads that are not public (privateReads.js): a person's own registration, teams, partner contact details and ladder account.
  readPrivate: { auth: 'user', run: async ({ data, caller, store }) => ({ value: readPrivate(data?.path, caller, { state: await read(store, ROOT_KEY), ladder: await read(store, LADDER_KEY) }) }) },

  // ---- backups ----
  backupNow: { auth: 'admin', run: async ({ env }) => { try { return await need(env, 'takeBackup')(); } catch (error) {
    if (error instanceof CallableError) throw error; console.error('Backup failed', { name: error?.name, message: error?.message });
    throw new CallableError('internal', 'The backup could not be saved.'); } } },

  // ---- singles ladder ----
  ladderAction: { auth: 'user', run: async ({ data, caller, store, env, now, id }) => {
    if (caller.anonymous) throw new CallableError('permission-denied', 'Sign in with your player account.');
    const admin = canOrganise(caller.roles ?? (caller.admin ? ['admin'] : []), 'ladder'), payload = data && typeof data === 'object' && !Array.isArray(data) ? { ...data } : {};
    if (['enroll', 'syncPlayers', 'link'].includes(payload.action)) {                // facts the server looks up itself, for organizers only
      if (!admin) throw new CallableError('permission-denied', 'Organizer access is required.');
      if (payload.action === 'enroll') {
        if (!isLadderKey(payload.playerId)) throw new CallableError('invalid-argument', 'Choose a player.');
        const player = await need(env, 'readPublic')(`pprcMaster/players/${payload.playerId}`);
        if (!player?.name || player.mergedInto || player.retired) throw new CallableError('failed-precondition', 'Choose a current player from the PPRC list.');
        payload.name = player.name; payload.utr = pprcUtr(player); payload.verified = pprcVerified(await env.readPublic(`pprcMaster/ratings/${payload.playerId}`));
      } else if (payload.action === 'syncPlayers') {
        if (!isLadderKey(payload.seasonId)) throw new CallableError('invalid-argument', 'Choose a season.');
        const ids = Object.keys((await read(store, LADDER_KEY)).public?.[payload.seasonId]?.players || {}), readPublic = need(env, 'readPublic');
        const records = await Promise.all(ids.map(async pid => ({ player: await readPublic(`pprcMaster/players/${pid}`), rating: await readPublic(`pprcMaster/ratings/${pid}`) })));
        payload.players = Object.fromEntries(ids.map((pid, i) => [pid, records[i].player ? { name: records[i].player.name, utr: pprcUtr(records[i].player), verified: pprcVerified(records[i].rating) } : null]).filter(([, value]) => value));
      } else {
        if (!isLadderKey(payload.uid)) throw new CallableError('invalid-argument', 'Choose a sign-in account.');
        const account = await need(env, 'authAdmin').findByUid(payload.uid);
        if (!account || account.banned_until || !account.email) throw new CallableError('failed-precondition', 'Choose an existing, enabled sign-in account.');
      }
    }
    return ladderMutate(store, payload, { uid: caller.uid, admin }, id(), now);
  } },

  // Hourly, from the database scheduler (see docs/SUPABASE_APP.md): unanswered challenges and inactivity, for every running season.
  // Admin: update PPRC players' UTRs from a file (the browser has already matched the names), then re-rate everyone from the stored matches.
  // Writes only pprcMaster nodes; never touches the tournament documents. Two admins uploading at the very same moment: the later one wins.
  syncPprcUtr: { auth: 'admin', run: async ({ data, env, now }) => {
    let updates;
    try { updates = validateUtrUpdates(data?.updates); } catch (error) { throw new CallableError('invalid-argument', error.message); }
    const master = (await need(env, 'readPublic')('pprcMaster')) || {}, clubs = (await env.readPublic('pprcClubs')) || {};
    const players = master.players || {}, nameIndex = master.nameIndex || {}, utrHistory = master.utrHistory || {};
    if (!Object.keys(players).length) throw new CallableError('failed-precondition', 'The PPRC list has not been imported yet.');
    const result = refuse(() => applyUtrUpdates({ pprcMaster: { players, nameIndex, ratings: master.ratings || {} }, clubs }, updates, { now: now() }));
    const history = { ...utrHistory };
    for (const [id, entries] of Object.entries(result.utrHistory)) history[id] = { ...(history[id] || {}), ...entries };
    await need(env, 'writePprc')(JSON.parse(JSON.stringify({ players: { ...players, ...result.changedPlayers }, nameIndex: { ...nameIndex, ...result.newIndex }, utrHistory: history, ...result.derived })));
    return result.summary;
  } },

  ladderSweep: { auth: 'system', run: async ({ store, id, now }) => {
    const seasons = (await read(store, LADDER_KEY)).index?.seasons || {}, done = [];
    for (const [seasonId, season] of Object.entries(seasons)) if (season.status === 'active') { await ladderMutate(store, { action: 'sweep', seasonId }, { uid: 'system', system: true }, id(), now); done.push(seasonId); }
    return { swept: done };
  } }
};

// The app's data service on Supabase: the same methods the screens already use, so no screen changes.
//   reads        PostgREST functions public_state / read_public (supabaseReads.js), refreshed every 15 s and right after the person's own saves
//   private data the readPrivate callable (owner-scoped, supabase/functions/_shared/privateReads.js)
//   saves        POST <project>/functions/v1/api/<name> (the Edge Function), with the signed-in person's token
//   sign-in      Supabase Auth: the same usernames; a visitor is signed in anonymously, as before
import { rolesOf } from '@pprc/core/roles.js';
import { createClient } from '@supabase/supabase-js';
import { loginIdentifier } from '@traice/core/admins.js';
import { isPlayerEmail, playerLoginEmail } from '@ladder/core/playerAccount.js';
import { isCaptainEmail, loginEmail, normalizePassword } from '@traice/core/captainAccount.js';
import { createRpc, createSupabaseReads, poll, refreshAll } from './supabaseReads.js';
import { diagnose } from './diagnose.js';

const env = import.meta.env ?? {}, WRONG = 'Wrong username or password.';
const SIGN_IN_ERRORS = { over_request_rate_limit: 'Too many attempts. Wait a few minutes, then try again.', user_banned: 'This account is disabled.', over_email_send_rate_limit: 'Too many attempts. Wait a few minutes, then try again.' };
const signInMessage = (error, wrong) => SIGN_IN_ERRORS[error?.code] || (['invalid_credentials', 'validation_failed', 'user_not_found'].includes(error?.code) || error?.status === 400 ? wrong : error?.message || 'Could not sign in. Please retry.');
export const uidOf = user => (typeof user?.app_metadata?.legacy_uid === 'string' && user.app_metadata.legacy_uid ? user.app_metadata.legacy_uid : user?.id);

export function createSupabaseService({ url = env.VITE_SUPABASE_URL, anonKey = env.VITE_SUPABASE_ANON_KEY, client, fetchImpl = (...args) => fetch(...args), intervalMs = 15000 } = {}) {
  if (!url || !anonKey) throw new Error('Supabase setup is missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local, or run npm run demo.');
  const base = url.replace(/\/$/, ''), auth = (client ??= createClient(base, anonKey)).auth;
  const rpc = createRpc({ url: base, key: anonKey, fetchImpl }), reads = createSupabaseReads({ rpc, intervalMs });
  let stopped = false, anonymousPromise;

  // (ladderDemo exists on the local demo service only; the screens treat it as optional.)
  // Every save and private read: POST /functions/v1/api/<name> {data}. The answer is {result} or {error:{status,message}}.
  async function call(name, data = {}) {
    const token = (await auth.getSession()).data?.session?.access_token || anonKey;
    let response;
    try { response = await fetchImpl(`${base}/functions/v1/api/${name}`, { method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }); }
    catch { throw new Error('Could not reach the server. Check your connection and retry.'); }
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.error) throw new Error(body?.error?.message || `The request failed (${response.status}).`);
    return body.result;
  }
  const save = async (name, data) => { const result = await call(name, data); refreshAll(); return result; };
  const readPrivate = async path => (await call('readPrivate', { path })).value;
  const signIn = async (email, password, wrong) => { const { error } = await auth.signInWithPassword({ email, password }); if (error) throw new Error(signInMessage(error, wrong)); };
  const watch = (load, callback, onError = () => {}) => poll(load, callback, onError, intervalMs);

  return {
    mode: 'Supabase',
    info: { projectId: new URL(base).hostname.split('.')[0], host: new URL(base).host, root: 'traice2_0', season1Path: 'season1' },

    subscribePublic(callback, onError = () => {}) {
      let bootstrapAttempted = false;
      return reads.subscribePublic(app => {
        callback(app);
        if (!app.settings && !bootstrapAttempted) {                          // a brand-new project: set the tournament up once
          bootstrapAttempted = true;
          call('bootstrapTournament').then(refreshAll, error => onError(new Error(`Tournament setup could not finish: ${error.message}. The Supabase functions may not be deployed yet.`)));
        }
      }, onError);
    },
    subscribeLadder: reads.subscribeLadder,
    ladderAction: payload => save('ladderAction', payload),
    subscribeConnection(callback) {
      const report = () => callback(typeof navigator === 'undefined' || navigator.onLine !== false);
      report(); globalThis.addEventListener?.('online', report); globalThis.addEventListener?.('offline', report);
      return () => { globalThis.removeEventListener?.('online', report); globalThis.removeEventListener?.('offline', report); };
    },

    subscribeAuth(callback, onError) {
      stopped = false;
      const apply = async session => {
        if (stopped) return;
        if (!session) {
          callback({ uid: null, admin: false, anonymous: true });
          if (!anonymousPromise) anonymousPromise = Promise.resolve(auth.signInAnonymously()).then(({ error }) => { if (error && !stopped) onError(new Error(error.message)); }).catch(error => { if (!stopped) onError(new Error(error.message)); }).finally(() => { anonymousPromise = null; });
          return;
        }
        try {
          let user = session.user;
          if (!user.is_anonymous) { const fresh = await auth.getUser(); user = fresh.data?.user || user; }      // ask Supabase for the admin right as it is now, not as the token last said
          if (!stopped) callback({ uid: uidOf(user), email: user.email, roles: rolesOf(user), admin: rolesOf(user).includes('admin'), anonymous: user.is_anonymous === true, captain: isCaptainEmail(user.email), player: isPlayerEmail(user.email) });
        } catch (error) { if (!stopped) onError(new Error(error.message)); }
      };
      const { data } = auth.onAuthStateChange((_event, session) => { setTimeout(() => apply(session), 0); });   // never await Supabase inside this callback
      return () => { stopped = true; data.subscription.unsubscribe(); };
    },
    async login(username, password) {
      const alias = env.VITE_ADMIN_USERNAME || 'reddi2026', email = env.VITE_ADMIN_EMAIL || 'reddi2026@traice.local';
      await signIn(username.trim().toLowerCase() === alias.toLowerCase() ? email : loginIdentifier(username), password, 'Wrong password, or no account exists for this username.');
    },
    playerLogin: (username, password) => signIn(playerLoginEmail(username), String(password), WRONG),
    captainLogin: (username, password) => signIn(loginEmail(username), normalizePassword(password), WRONG),
    async logout() { const { error } = await auth.signOut(); if (error) throw new Error(error.message); },

    // Private data (the person's own, or everything for an administrator).
    getMyRegistration: async teamId => readPrivate(`registrations/${teamId}`),
    subscribeMyTeams: (uid, callback) => watch(async () => (await readPrivate(`teamsByOwner/${uid}`)) || {}, callback, () => callback({})),
    subscribePrivate: (callback, onError) => watch(async () => (await readPrivate('registrations')) || {}, callback, onError),
    subscribeMyPartnerPosts(uid, callback) {
      return watch(async () => {
        const ids = Object.keys((await readPrivate(`partnerByOwner/${uid}`)) || {}), posts = {};
        await Promise.all(ids.map(async id => { const post = await readPrivate(`partnerPrivate/${id}`).catch(() => null); if (post) posts[id] = post; }));
        return posts;
      }, callback, () => callback({}));
    },

    // Saves: one method per callable, same names as before.
    register: payload => save('registerTeam', payload),
    saveConfiguration: payload => save('saveConfiguration', payload),
    recalculate: () => save('recalculateTiers', {}),
    getGroupRosterDrafts: () => call('groupRosterDrafts'),
    generateFixtures: payload => save('generateFixtures', payload),
    generatePlayoffs: payload => save('generatePlayoffs', payload),
    createPartnerPost: payload => save('createPartnerPost', payload),
    expressInterest: payload => save('expressInterest', payload),
    closePartnerPost: payload => save('closePartnerPost', payload),
    markPartnerPicked: payload => save('markPartnerPicked', payload),
    reopenPartnerPost: payload => save('reopenPartnerPost', payload),
    backupNow: () => call('backupNow'),
    saveCalendar: payload => save('saveCalendar', payload),
    autoSchedule: payload => save('autoSchedule', payload),
    addBufferWeeks: payload => save('addBufferWeeks', payload),
    listAdmins: () => call('listAdmins'),
    listAccounts: () => call('listAccounts'),
    kocWrite: ops => call('kocWrite', { ops }),
    kocPlaceBet: payload => call('kocPlaceBet', payload),
    kocWallet: () => call('kocWallet'),
    setRoles: payload => call('setRoles', payload),
    createAdmin: payload => call('createAdmin', payload),
    resetAdminPassword: payload => call('resetAdminPassword', payload),
    removeAdmin: payload => call('removeAdmin', payload),
    saveEarlyBird: payload => save('saveEarlyBird', payload),
    saveLeagueRules: payload => save('saveLeagueRules', payload),
    setSchedule: payload => save('setSchedule', payload),
    moveFixture: payload => save('moveFixture', payload),
    issueChallenge: payload => save('issueChallenge', payload),
    updateTeam: payload => save('updateTeam', payload),
    syncPprcUtr: payload => save('syncPprcUtr', payload),
    linkPprc: payload => save('linkPprc', payload),
    withdrawTeam: payload => save('withdrawTeam', payload),
    resetCaptainLogin: payload => save('resetCaptainLogin', payload),
    importSeason1: season => save('importSeason1', { season }),
    manageSeason: payload => save('manageSeason', payload),
    submitResult: payload => save('submitResult', payload),
    reviewResult: payload => save('reviewResult', payload),

    // Read-only diagnostics: nothing here writes, and no sign-in is attempted.
    async runChecks(report) {
      const step = async (id, label, check) => { report({ id, label, status: 'running' }); try { report({ id, label, ...(await check()) }); } catch (error) { report({ id, label, status: 'fail', detail: error?.message || String(error), fix: diagnose(`${error?.code || ''} ${error?.message || ''}`) }); } };
      await step('config', 'Supabase project', async () => ({ status: 'ok', detail: `${new URL(base).host} · data in the traice2_0 document` }));
      let doc; await step('database', 'Database is readable', async () => { doc = await rpc('public_state', { p_key: 'traice2_0' }); return doc?.settings ? { status: 'ok', detail: 'tournament settings found' } : { status: 'warn', detail: 'reachable, but tournament settings are not initialized' }; });
      await step('backend', 'Backend health endpoint', async () => { const result = await call('healthCheck'); if (result?.ok !== true || result?.service !== 'traice') throw new Error('The backend returned an invalid health response.'); return { status: 'ok', detail: 'backend answers; this does not verify every deployed function' }; });
      await step('account', 'This browser’s account', async () => {
        const user = (await auth.getUser()).data?.user;
        if (!user || user.is_anonymous) return { status: 'ok', detail: 'not signed in as admin (sign in at /login)' };
        return user.app_metadata?.admin === true ? { status: 'ok', detail: `${user.email} is an administrator` } : { status: 'warn', detail: `${user.email} is signed in but has no admin role` };
      });
    }
  };
}

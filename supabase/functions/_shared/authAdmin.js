// Account management through Supabase Auth's admin API (service-role key; server only). The handlers talk to this small interface, not to HTTP,
// so tests use an in-memory version of it. An account's "uid" in this app is app_metadata.legacy_uid when it has one (cap_<teamId> for captains,
// the uid an account had before it was moved to Supabase), otherwise the Supabase user id: the same rule auth.js uses for the caller.
export class AccountError extends Error { constructor(code, message) { super(message); this.name = 'AccountError'; this.code = code; } }
export const uidOf = user => (typeof user?.app_metadata?.legacy_uid === 'string' && user.app_metadata.legacy_uid ? user.app_metadata.legacy_uid : user?.id);

export function supabaseAuthAdmin({ url, serviceKey, fetchImpl = (...args) => fetch(...args) }) {
  const base = `${url.replace(/\/$/, '')}/auth/v1/admin`;
  const call = (path, { method = 'GET', body } = {}) => fetchImpl(`${base}${path}`, { method, headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const must = async (response, what) => { if (!response.ok) throw new AccountError('failed', `${what} failed (${response.status})`); return response.json(); };
  const api = {
    async list() {                                                    // every account, page by page (a club has hundreds, not millions)
      const users = [];
      for (let page = 1; page < 200; page++) {
        const body = await must(await call(`/users?page=${page}&per_page=1000`), 'Listing accounts');
        users.push(...(body.users ?? [])); if ((body.users ?? []).length < 1000) break;
      }
      return users;
    },
    async create({ email, password, legacyUid, admin = false, displayName }) {
      const response = await call('/users', { method: 'POST', body: { email, password, email_confirm: true, app_metadata: { ...(legacyUid ? { legacy_uid: legacyUid } : {}), ...(admin ? { admin: true } : {}) }, user_metadata: displayName ? { displayName } : {} } });
      if (response.status === 422 && /exist|registered/i.test(await response.clone().text().catch(() => ''))) throw new AccountError('email-exists', 'That sign-in name is taken.');
      return must(response, 'Creating the account');
    },
    async findByUid(uid) { return (await api.list()).find(user => uidOf(user) === uid) ?? null; },
    // An administrator vouches for the new address, so it is confirmed at once (a typo would otherwise lock the person out until they confirm).
    async setEmail(id, email) { await must(await call(`/users/${id}`, { method: 'PUT', body: { email, email_confirm: true } }), 'Changing the e-mail'); },
    async setPassword(id, password) { await must(await call(`/users/${id}`, { method: 'PUT', body: { password } }), 'Changing the password'); },
    async setAdmin(id, admin) { await must(await call(`/users/${id}`, { method: 'PUT', body: { app_metadata: { admin } } }), 'Changing the admin right'); },
    // Roles live in app_metadata.roles; the older admin flag is kept in step so nothing that still reads it breaks.
    async setRoles(id, roles) { await must(await call(`/users/${id}`, { method: 'PUT', body: { app_metadata: { roles, admin: roles.includes('admin') } } }), 'Changing the roles'); },
    async remove(id) { const response = await call(`/users/${id}`, { method: 'DELETE' }); if (!response.ok && response.status !== 404) throw new AccountError('failed', `Removing the account failed (${response.status})`); },
    // Ends the person's other sessions. Best effort: the live admin check in auth.js already makes admin changes immediate, and a password change
    // is what locks the old password out. NOT YET CONFIRMED against a real project (docs/SUPABASE_APP.md, "to verify on staging").
    async endSessions(id) { await call(`/users/${id}/sessions`, { method: 'DELETE' }).catch(() => {}); }
  };
  return api;
}

import { useCallback, useEffect, useState } from 'react';
import { CLUB_MODULES } from '@pprc/core/roles.js';
import { Message } from './UI';

// Admin → People and roles: give someone the right to organise one module (the ladder, TRIACE, KOC), or take it away. Admin and
// the captain/player roles are shown but managed elsewhere (the Admins list; captain and player accounts come from their sign-ups).
const organiserRoles = CLUB_MODULES.map(module => `organiser:${module}`);
export default function RolesAdmin({ service, disabled }) {
  const [accounts, setAccounts] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const load = useCallback(async () => { try { setAccounts((await service.listAccounts()).accounts); } catch (e) { setError(e.message); setAccounts([]); } }, [service]);
  useEffect(() => { if (!disabled) load(); }, [disabled, load]);
  async function toggle(account, role) {
    const roles = account.roles.includes(role) ? account.roles.filter(r => r !== role) : [...account.roles, role];
    setBusy(true); setError(''); setMessage('');
    try { await service.setRoles({ uid: account.uid, roles }); setMessage(`Saved roles for ${account.username}.`); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <section className="card roles-admin pane pane-admins" aria-labelledby="roles-title">
      <h3 id="roles-title">People and roles</h3>
      <p className="small">An organiser can run one module without being an administrator. Changes apply at once.</p>
      <Message error>{error}</Message>
      <Message>{message}</Message>
      <ul className="admin-list">
        {(accounts || []).map(account => (
          <li key={account.uid}>
            <span><b>{account.username}</b>{account.you ? ' (you)' : ''}<small> {account.roles.filter(r => !r.startsWith('organiser:')).join(', ') || 'no role yet'}</small></span>
            <span className="card-actions">
              {organiserRoles.map(role => <label key={role} className="checkbox"><input type="checkbox" checked={account.roles.includes(role)} disabled={busy || disabled} onChange={() => toggle(account, role)} /><span>{role.slice(10)}</span></label>)}
            </span>
          </li>
        ))}
        {accounts === null && <li className="small">Loading…</li>}
      </ul>
    </section>
  );
}

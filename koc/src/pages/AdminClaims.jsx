import React, { useEffect, useMemo, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import { adminUnclaimPlayer, adminUpdateContact, approveClaim, deleteClaimRequest, mergePlayers, rejectClaim, resetClaimRequest, setAccountRole, setPlayerLock, subscribeAllPlayers, subscribeClaimRequests, subscribePlayerAdmin } from '../services/PlayerAdminService';
import { sendTeamInvite } from '../services/TeamInviteService';

const TABS = ['pending', 'approved', 'rejected', 'all'];

function timeAgo(ts) {
  if (!ts) return '';
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export default function AdminClaims() {
  const { session } = useAuth();
  const [requests, setRequests] = useState([]);
  const [tab, setTab] = useState('pending');
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');

  // Player controls (lock / merge)
  const [lockId, setLockId] = useState('');
  const [mergeFrom, setMergeFrom] = useState('');
  const [mergeTo, setMergeTo] = useState('');
  const [inviteUid, setInviteUid] = useState('');
  const [inviteTeam, setInviteTeam] = useState('');
  const [roleUid, setRoleUid] = useState('');
  const [roleValue, setRoleValue] = useState('admin');

  // Claimed profiles list (self-service + admin-approved players) + lock overlay.
  const [players, setPlayers] = useState([]);
  const [playerAdmin, setPlayerAdmin] = useState({});
  const [pquery, setPquery] = useState('');

  useEffect(() => subscribeClaimRequests(setRequests), []);
  useEffect(() => subscribeAllPlayers(setPlayers), []);
  useEffect(() => subscribePlayerAdmin(setPlayerAdmin), []);

  const filteredPlayers = useMemo(() => {
    const q = pquery.trim().toLowerCase();
    if (!q) return players;
    return players.filter((p) => [p.fullName, p.linkedRoster?.teamName, p.currentTeamId, p.playerId, p.uid]
      .some((v) => String(v || '').toLowerCase().includes(q)));
  }, [players, pquery]);

  const shown = useMemo(() => tab === 'all' ? requests : requests.filter((r) => r.status === tab), [requests, tab]);
  const counts = useMemo(() => requests.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {}), [requests]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3200); };

  const doApprove = async (req) => {
    setBusy(req.requestId);
    try { const { playerId } = await approveClaim(req, session); flash(`Approved — created player ${playerId}.`); }
    catch (e) { flash(e?.message || 'Approve failed.'); }
    finally { setBusy(''); }
  };
  const doReject = async (req) => {
    const reason = window.prompt('Reason for rejecting this claim? (optional)') ?? '';
    setBusy(req.requestId);
    try { await rejectClaim(req, reason, session); flash('Claim rejected.'); }
    catch (e) { flash(e?.message || 'Reject failed.'); }
    finally { setBusy(''); }
  };
  const doReset = async (req) => {
    const warnPlayer = req.status === 'approved' && req.assignedPlayerId
      ? `\n\nNote: the player record ${req.assignedPlayerId} created on approval stays in place (it can only be removed in the server-verified admin pass). This just reopens the request for re-review.`
      : '';
    if (!window.confirm(`Reset this claim back to Pending for re-review?${warnPlayer}`)) return;
    setBusy(req.requestId);
    try { await resetClaimRequest(req, session); flash('Claim reset to pending.'); }
    catch (e) { flash(e?.message || 'Reset failed.'); }
    finally { setBusy(''); }
  };
  const doDelete = async (req) => {
    const warnPlayer = req.status === 'approved' && req.assignedPlayerId
      ? `\n\nNote: the player record ${req.assignedPlayerId} created on approval is NOT removed here (owner/server-admin scoped). Only the claim request is deleted.`
      : '';
    if (!window.confirm(`Delete this claim request permanently? The claimant will be able to submit a fresh claim.${warnPlayer}`)) return;
    setBusy(req.requestId);
    try { await deleteClaimRequest(req, session); flash('Claim deleted.'); }
    catch (e) { flash(e?.message || 'Delete failed.'); }
    finally { setBusy(''); }
  };
  const doLock = async (locked) => {
    if (!lockId.trim()) return flash('Enter a player ID.');
    try { await setPlayerLock(lockId.trim(), locked, session); flash(`Player ${locked ? 'locked' : 'unlocked'}.`); }
    catch (e) { flash(e?.message || 'Lock failed.'); }
  };
  const doMerge = async () => {
    try { await mergePlayers(mergeFrom.trim(), mergeTo.trim(), session); flash('Merge recorded.'); setMergeFrom(''); setMergeTo(''); }
    catch (e) { flash(e?.message || 'Merge failed.'); }
  };
  const doInvite = async () => {
    try { await sendTeamInvite(session, inviteUid.trim(), { teamName: inviteTeam.trim() }); flash('Team invite sent.'); setInviteUid(''); setInviteTeam(''); }
    catch (e) { flash(e?.message || 'Invite failed.'); }
  };
  const doSetRole = async () => {
    if (!roleUid.trim()) return flash('Enter an account UID.');
    if (!window.confirm(`Set account ${roleUid.trim()} to role “${roleValue}”?`)) return;
    setBusy(`role-${roleUid}`);
    try { await setAccountRole(roleUid.trim(), roleValue, session); flash(`Role set to ${roleValue}.`); setRoleUid(''); }
    catch (e) { flash(e?.message || 'Set role failed.'); }
    finally { setBusy(''); }
  };
  const lockPlayerRow = async (playerId, locked) => {
    setBusy(playerId);
    try { await setPlayerLock(playerId, locked, session); flash(`Player ${locked ? 'locked' : 'unlocked'}.`); }
    catch (e) { flash(e?.message || 'Lock failed.'); }
    finally { setBusy(''); }
  };
  const unclaimPlayerRow = async (p) => {
    if (!window.confirm(`Delete this claim and free “${p.fullName}” so it can be claimed again?\n\nRemoves the player record, frees the roster name, and unlinks the account. This cannot be undone.`)) return;
    setBusy(p.playerId);
    try { await adminUnclaimPlayer(p.playerId, session); flash(`Unclaimed ${p.fullName}. The roster identity is free to claim again.`); }
    catch (e) { flash(e?.message || 'Unclaim failed.'); }
    finally { setBusy(''); }
  };
  const editContactRow = async (p) => {
    if (!p.uid) { flash('This profile has no linked account to edit.'); return; }
    const email = window.prompt(`New contact email for ${p.fullName} (leave blank to keep).\nNote: this updates the stored contact email, not their login email.`, '');
    if (email == null) return;
    const phone = window.prompt(`New phone for ${p.fullName} (leave blank to keep):`, '');
    if (phone == null) return;
    if (!email.trim() && !phone.trim()) { flash('Nothing to update.'); return; }
    setBusy(p.playerId);
    try {
      await adminUpdateContact(p.uid, { email: email.trim() || undefined, phone: phone.trim() || undefined }, session);
      flash(`Updated contact for ${p.fullName}.`);
    } catch (e) { flash(e?.message || 'Update failed.'); }
    finally { setBusy(''); }
  };

  return (
    <main className="container admin-claims-shell" data-testid="admin-claims-page">
      <header className="page-title">
        <h1>Player Claims &amp; Controls</h1>
        <p>Review claim requests and manage player profiles. Every action is written to the audit log.</p>
      </header>

      <section className="card acx-section">
        <div className="acx-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`acx-tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}{t !== 'all' && counts[t] ? ` (${counts[t]})` : ''}
            </button>
          ))}
        </div>

        {shown.length === 0 && <p className="acx-empty">No {tab === 'all' ? '' : tab} claim requests.</p>}
        <div className="acx-list">
          {shown.map((r) => (
            <div className="acx-item" key={r.requestId} data-testid={`claim-${r.requestId}`}>
              <div className="acx-item-main">
                <div className="acx-item-head">
                  <strong>{r.target?.name || 'Unknown player'}</strong>
                  <span className={`acx-status ${r.status}`}>{r.status}</span>
                </div>
                <div className="acx-item-meta">
                  Claimed by <strong>{r.claimantName || '—'}</strong> · {r.claimantEmail}{r.claimantPhone ? ` · ${r.claimantPhone}` : ''}
                </div>
                <div className="acx-item-meta">
                  Target team: {r.target?.teamName || '—'}{r.target?.rating ? ` · UTR ${r.target.rating}` : ''} · {timeAgo(r.createdAt)}
                  {r.assignedPlayerId ? ` · → ${r.assignedPlayerId}` : ''}
                  {r.rejectReason ? ` · reason: ${r.rejectReason}` : ''}
                </div>
              </div>
              <div className="acx-item-actions">
                {r.status === 'pending' && (
                  <>
                    <button className="btn small success" disabled={busy === r.requestId} onClick={() => doApprove(r)} data-testid={`approve-${r.requestId}`}>Approve</button>
                    <button className="btn small ghost" disabled={busy === r.requestId} onClick={() => doReject(r)} data-testid={`reject-${r.requestId}`}>Reject</button>
                  </>
                )}
                {(r.status === 'approved' || r.status === 'rejected') && (
                  <button className="btn small ghost" disabled={busy === r.requestId} onClick={() => doReset(r)} data-testid={`reset-${r.requestId}`}>Reset to pending</button>
                )}
                <button className="btn small danger" disabled={busy === r.requestId} onClick={() => doDelete(r)} data-testid={`delete-${r.requestId}`}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card acx-section" data-testid="admin-claimed-profiles">
        <div className="acx-item-head" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Claimed profiles</h2>
          <span className="acx-status approved">{players.length}</span>
        </div>
        <p className="hint" style={{ margin: '.25rem 0 .6rem' }}>Every player profile — including self-service claims that never create a claim request. Search by name, team, player ID, or account UID.</p>
        <input className="input" placeholder="Search profiles…" value={pquery} onChange={(e) => setPquery(e.target.value)} data-testid="profiles-search" style={{ marginBottom: '.7rem' }} />
        {players.length === 0 && <p className="acx-empty" data-testid="profiles-empty">No player profiles yet.</p>}
        {players.length > 0 && filteredPlayers.length === 0 && <p className="acx-empty">No profiles match “{pquery}”.</p>}
        <div className="acx-list">
          {filteredPlayers.map((p) => {
            const locked = !!playerAdmin?.[p.playerId]?.locked;
            const mergedInto = playerAdmin?.[p.playerId]?.mergedInto;
            return (
              <div className="acx-item" key={p.playerId} data-testid={`profile-${p.playerId}`}>
                <div className="acx-item-main">
                  <div className="acx-item-head">
                    <strong>{p.fullName || 'Unnamed player'}</strong>
                    {p.verified && <span className="acx-status approved">verified</span>}
                    {locked && <span className="acx-status rejected">locked</span>}
                    {mergedInto && <span className="acx-status pending">merged→{mergedInto}</span>}
                  </div>
                  <div className="acx-item-meta">
                    {p.linkedRoster?.teamName || p.currentTeamId || 'No team'} · {p.claimStatus || 'owned'}{p.rating ? ` · UTR ${p.rating}` : ''}
                  </div>
                  <div className="acx-item-meta">ID {p.playerId}{p.uid ? ` · UID ${p.uid}` : ''}</div>
                </div>
                <div className="acx-item-actions">
                  {locked
                    ? <button className="btn small ghost" disabled={busy === p.playerId} onClick={() => lockPlayerRow(p.playerId, false)} data-testid={`unlock-${p.playerId}`}>Unlock</button>
                    : <button className="btn small warn" disabled={busy === p.playerId} onClick={() => lockPlayerRow(p.playerId, true)} data-testid={`lock-${p.playerId}`}>Lock</button>}
                  {p.uid && <button className="btn small ghost" disabled={busy === p.playerId} onClick={() => editContactRow(p)} data-testid={`edit-contact-${p.playerId}`}>Edit email/phone</button>}
                  <button className="btn small danger" disabled={busy === p.playerId} onClick={() => unclaimPlayerRow(p)} data-testid={`unclaim-${p.playerId}`}>Delete / unclaim</button>
                  <button className="btn small ghost" onClick={() => { setLockId(p.playerId); setMergeFrom(p.playerId); if (p.uid) setRoleUid(p.uid); flash('Loaded into player controls below.'); }} data-testid={`use-${p.playerId}`}>Use in controls</button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card acx-section">
        <h2>Player controls</h2>
        <div className="acx-control-row">
          <input className="input" placeholder="Player ID (PLYR-…)" value={lockId} onChange={(e) => setLockId(e.target.value)} />
          <button className="btn small warn" onClick={() => doLock(true)}>Lock</button>
          <button className="btn small ghost" onClick={() => doLock(false)}>Unlock</button>
        </div>
        <div className="acx-control-row">
          <input className="input" placeholder="Merge from (source ID)" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)} />
          <input className="input" placeholder="Merge into (target ID)" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)} />
          <button className="btn small" onClick={doMerge}>Merge</button>
        </div>
        <div className="acx-control-row">
          <input className="input" placeholder="Invite member (uid)" value={inviteUid} onChange={(e) => setInviteUid(e.target.value)} />
          <input className="input" placeholder="To team (name)" value={inviteTeam} onChange={(e) => setInviteTeam(e.target.value)} />
          <button className="btn small" onClick={doInvite} data-testid="send-invite">Invite</button>
        </div>
        <div className="acx-control-row">
          <input className="input" placeholder="Account UID (from a profile above)" value={roleUid} onChange={(e) => setRoleUid(e.target.value)} data-testid="role-uid" />
          <select className="select" value={roleValue} onChange={(e) => setRoleValue(e.target.value)} data-testid="role-select">
            <option value="user">user</option>
            <option value="captain">captain</option>
            <option value="admin">admin</option>
            <option value="super_admin">super_admin</option>
          </select>
          <button className="btn small" onClick={doSetRole} disabled={busy === `role-${roleUid}`} data-testid="set-role">Set role</button>
        </div>
        <p className="hint">Lock/merge/transfer are recorded as admin metadata and audited. Ownership transfer and full record migration are handled in a later hardening pass with server-verified admin claims.</p>
      </section>

      {toast && <div className="acx-toast" role="status">{toast}</div>}
    </main>
  );
}

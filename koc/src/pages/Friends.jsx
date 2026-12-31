import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import {
  acceptFriendRequest, declineFriendRequest, removeFriend,
  searchMembers, sendFriendRequest, subscribeFriendRequests, subscribeFriends
} from '../services/FriendService';
import { acceptTeamInvite, declineTeamInvite, subscribeTeamInvites } from '../services/TeamInviteService';

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
}

export default function Friends() {
  const navigate = useNavigate();
  const { account, masterUser, authReady, isSignedIn } = useUserAccount();
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState([]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [requested, setRequested] = useState({});
  const [invites, setInvites] = useState([]);
  const [toast, setToast] = useState('');
  const uid = account?.uid;

  useEffect(() => { if (authReady && !isSignedIn) navigate('/signup', { replace: true }); }, [authReady, isSignedIn, navigate]);
  useEffect(() => {
    if (!uid) return undefined;
    const u1 = subscribeFriends(uid, setFriends);
    const u2 = subscribeFriendRequests(uid, setRequests);
    const u3 = subscribeTeamInvites(uid, setInvites);
    return () => { u1(); u2(); u3(); };
  }, [uid]);

  const friendUids = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const runSearch = async () => {
    if (q.trim().length < 2) { setResults([]); return; }
    setSearching(true);
    try { setResults(await searchMembers(q, uid)); }
    finally { setSearching(false); }
  };

  const add = async (m) => {
    await sendFriendRequest(uid, masterUser, m);
    setRequested((r) => ({ ...r, [m.ownerUid]: true }));
    flash(`Friend request sent to ${m.name}.`);
  };

  return (
    <main className="container social-shell" data-testid="friends-page">
      <header className="page-title social-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Community</span>
          <h1>Friends</h1>
          <p>{friends.length} friend{friends.length === 1 ? '' : 's'}{requests.length ? ` · ${requests.length} request${requests.length === 1 ? '' : 's'}` : ''}</p>
        </div>
      </header>

      {requests.length > 0 && (
        <>
          <div className="rl-sec-head"><h2>Requests</h2><div className="ln" /></div>
          <section className="card social-list" data-testid="friend-requests">
            {requests.map((r) => (
              <div className="friend-row" key={r.fromUid}>
                <span className="friend-avatar">{initials(r.fromName)}</span>
                <span className="friend-name">{r.fromName}</span>
                <span className="friend-actions">
                  <button className="btn small success" onClick={() => acceptFriendRequest(uid, masterUser, r)} data-testid={`accept-${r.fromUid}`}>Accept</button>
                  <button className="btn small ghost" onClick={() => declineFriendRequest(uid, r)}>Decline</button>
                </span>
              </div>
            ))}
          </section>
        </>
      )}

      {invites.length > 0 && (
        <>
          <div className="rl-sec-head"><h2>Team invitations</h2><div className="ln" /></div>
          <section className="card social-list" data-testid="team-invites">
            {invites.map((iv) => (
              <div className="friend-row" key={iv.id}>
                <span className="friend-avatar">🎾</span>
                <span className="friend-name">{iv.teamName}<em style={{ display: 'block', color: 'var(--s3-muted)', fontWeight: 400, fontSize: '.8rem' }}>from {iv.fromName}</em></span>
                <span className="friend-actions">
                  <button className="btn small success" onClick={() => acceptTeamInvite(uid, masterUser, iv)} data-testid={`accept-invite-${iv.id}`}>Accept</button>
                  <button className="btn small ghost" onClick={() => declineTeamInvite(uid, iv)}>Decline</button>
                </span>
              </div>
            ))}
          </section>
        </>
      )}

      <div className="rl-sec-head"><h2>Find members</h2><div className="ln" /></div>
      <section className="card social-search">
        <div className="social-search-row">
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runSearch()} placeholder="Search members by name…" data-testid="friend-search" />
          <button className="btn small" onClick={runSearch} disabled={searching}>{searching ? 'Searching…' : 'Search'}</button>
        </div>
        <div className="social-results">
          {results.map((m) => {
            const isFriend = friendUids.has(m.ownerUid);
            const sent = requested[m.ownerUid];
            return (
              <div className="friend-row" key={m.ownerUid}>
                <span className="friend-avatar">{initials(m.name)}</span>
                <Link className="friend-name" to={`/players?p=${encodeURIComponent(m.name)}`}>{m.name}</Link>
                <span className="friend-actions">
                  {isFriend ? <span className="friend-tag">Friends</span>
                    : sent ? <span className="friend-tag">Requested</span>
                    : <button className="btn small" onClick={() => add(m)} data-testid={`add-${m.ownerUid}`}>Add friend</button>}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="rl-sec-head"><h2>Your friends</h2><div className="ln" /></div>
      <section className="card social-list" data-testid="friends-list">
        {friends.length === 0 && <p className="hint">No friends yet — search above to connect with other members.</p>}
        {friends.map((f) => (
          <div className="friend-row" key={f.uid}>
            <span className="friend-avatar">{initials(f.name)}</span>
            <span className="friend-name">{f.name}</span>
            <span className="friend-actions">
              <button className="btn small" onClick={() => navigate(`/messages?to=${encodeURIComponent(f.uid)}&name=${encodeURIComponent(f.name)}`)} data-testid={`msg-${f.uid}`}>Message</button>
              <button className="btn small ghost" onClick={() => removeFriend(uid, f.uid)}>Remove</button>
            </span>
          </div>
        ))}
      </section>

      {toast && <div className="acx-toast" role="status">{toast}</div>}
    </main>
  );
}

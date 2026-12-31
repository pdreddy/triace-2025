import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import { markAllRead, markRead, subscribeNotifications, unreadCount } from '../services/NotificationService';

const ICONS = { friend_request: '👋', friend_accept: '🤝', prediction: '🎯', reward: '🎁', system: '🔔', info: '🔔' };

function timeAgo(ts) {
  if (!ts) return '';
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export default function Notifications() {
  const navigate = useNavigate();
  const { account, authReady, isSignedIn } = useUserAccount();
  const [items, setItems] = useState([]);
  const uid = account?.uid;

  useEffect(() => { if (authReady && !isSignedIn) navigate('/signup', { replace: true }); }, [authReady, isSignedIn, navigate]);
  useEffect(() => (uid ? subscribeNotifications(uid, setItems) : undefined), [uid]);

  const unread = unreadCount(items);

  return (
    <main className="container social-shell" data-testid="notifications-page">
      <header className="page-title social-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Inbox</span>
          <h1>Notifications</h1>
          <p>{unread ? `${unread} unread` : 'You’re all caught up.'}</p>
        </div>
        {unread > 0 && <button className="btn small ghost" onClick={() => markAllRead(uid, items)} data-testid="mark-all-read">Mark all read</button>}
      </header>

      <section className="card social-list" data-testid="notification-list">
        {items.length === 0 && <p className="hint">No notifications yet.</p>}
        {items.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`notif-item${n.read ? '' : ' unread'}`}
            onClick={() => !n.read && markRead(uid, n.id)}
          >
            <span className="notif-icon" aria-hidden="true">{ICONS[n.type] || '🔔'}</span>
            <span className="notif-copy">
              <span className="notif-title">{n.title}</span>
              {n.body && <span className="notif-body">{n.body}</span>}
            </span>
            <span className="notif-time">{timeAgo(n.at)}</span>
          </button>
        ))}
      </section>
    </main>
  );
}

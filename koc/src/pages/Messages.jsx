import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import { getPlayer } from '../services/PlayerService';
import { markThreadRead, sendMessage, subscribeMessages, subscribeThreads, threadIdFor } from '../services/MessagingService';

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
}

export default function Messages() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { account, masterUser, authReady, isSignedIn } = useUserAccount();
  const [threads, setThreads] = useState([]);
  const [active, setActive] = useState(null); // { withUid, withName, threadId }
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const endRef = useRef(null);
  const uid = account?.uid;

  useEffect(() => { if (authReady && !isSignedIn) navigate('/signup', { replace: true }); }, [authReady, isSignedIn, navigate]);
  useEffect(() => (uid ? subscribeThreads(uid, setThreads) : undefined), [uid]);

  // Deep-link: /messages?to=<uid>&name=<name> opens/starts a conversation.
  useEffect(() => {
    const to = params.get('to');
    if (!uid || !to) return;
    const name = params.get('name');
    if (name) { setActive({ withUid: to, withName: name, threadId: threadIdFor(uid, to) }); return; }
    // Resolve a display name from the player record if not supplied.
    let cancelled = false;
    (async () => {
      const p = await getPlayer(params.get('pid') || '');
      if (!cancelled) setActive({ withUid: to, withName: p?.fullName || 'Member', threadId: threadIdFor(uid, to) });
    })();
    return () => { cancelled = true; };
  }, [uid, params]);

  useEffect(() => {
    if (!active?.threadId) return undefined;
    const unsub = subscribeMessages(active.threadId, setMessages);
    if (uid) markThreadRead(uid, active.threadId);
    return unsub;
  }, [active, uid]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const openThread = (t) => setActive({ withUid: t.withUid, withName: t.withName, threadId: t.threadId });

  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !active?.withUid) return;
    setText('');
    await sendMessage({ fromUid: uid, fromName: masterUser?.fullName, toUid: active.withUid, toName: active.withName, text: body });
  };

  return (
    <main className="container social-shell msg-shell" data-testid="messages-page">
      <header className="page-title social-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Direct messages</span>
          <h1>Messages</h1>
          <p>{threads.length ? `${threads.length} conversation${threads.length === 1 ? '' : 's'}` : 'Message your friends and rivals.'}</p>
        </div>
      </header>

      <div className={`msg-layout${active ? ' has-active' : ''}`}>
        <aside className="card msg-threads" data-testid="msg-threads">
          {threads.length === 0 && <p className="hint">No conversations yet. Start one from a friend’s profile.</p>}
          {threads.map((t) => (
            <button key={t.threadId} type="button" className={`msg-thread${active?.threadId === t.threadId ? ' active' : ''}${t.unread ? ' unread' : ''}`} onClick={() => openThread(t)}>
              <span className="friend-avatar">{initials(t.withName)}</span>
              <span className="msg-thread-copy">
                <span className="msg-thread-name">{t.withName}</span>
                <span className="msg-thread-last">{t.last}</span>
              </span>
              {t.unread && <span className="msg-dot" aria-label="unread" />}
            </button>
          ))}
        </aside>

        <section className="card msg-panel" data-testid="msg-panel">
          {!active ? (
            <div className="msg-empty"><p className="hint">Select a conversation to start chatting.</p></div>
          ) : (
            <>
              <div className="msg-panel-head"><button type="button" className="msg-mobile-back" onClick={() => setActive(null)} aria-label="Back to conversations">‹</button><span className="friend-avatar">{initials(active.withName)}</span><strong>{active.withName}</strong></div>
              <div className="msg-stream">
                {messages.map((m) => (
                  <div key={m.id} className={`msg-bubble${m.from === uid ? ' mine' : ''}`}>{m.text}</div>
                ))}
                <div ref={endRef} />
              </div>
              <form className="msg-compose" onSubmit={send}>
                <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…" data-testid="msg-input" />
                <button className="btn small" type="submit" data-testid="msg-send">Send</button>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

import { useTournament } from '../hooks/useTournament';
import { useMyPosts } from '../features/partners/useMyPosts.js';
import { useState, useMemo } from 'react';
import { LIMITS } from '@traice/core/partners.js';
import { DAY, toUtr } from '../features/partners/model.js';
import { Icon } from '../components/Icons';
import { PostForm } from '../features/partners/PostForm.jsx';
import { Message, Field, EmptyState } from '../components/UI';
import { PostCard } from '../features/partners/PostCard.jsx';
import { Link } from 'react-router-dom';

export default function Partners() {
  const { data, service, user } = useTournament();
  const mine = useMyPosts(service, user?.uid);
  const [tab, setTab] = useState('players'),
    [posting, setPosting] = useState(false),
    [message, setMessage] = useState('');
  const [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [sort, setSort] = useState('new');
  const admin = !!user?.admin,
    settings = data?.settings;
  const posts = useMemo(
    () =>
      Object.values(data?.partnerPosts || {}).filter((p) => Date.now() - p.createdAt < LIMITS.expireDays * DAY),
    [data?.partnerPosts],
  );
  const range = useMemo(() => {
    try {
      return [toUtr(from), toUtr(to)];
    } catch {
      return [null, null];
    }
  }, [from, to]);
  const isPicked = (p) => p.status === 'picked';
  const open = posts.filter((p) => !isPicked(p)),
    pickedPosts = posts
      .filter((p) => isPicked(p) && Date.now() - (p.pickedAt || p.createdAt) < LIMITS.pickedDays * DAY)
      .sort((a, b) => (b.pickedAt || 0) - (a.pickedAt || 0));
  const inRange = (p) => (range[0] == null || p.utr >= range[0]) && (range[1] == null || p.utr <= range[1]);
  const shown = open
    .filter((p) => p.kind === (tab === 'teams' ? 'team' : 'player'))
    .filter(inRange)
    .sort((a, b) => (sort === 'utr' ? b.utr - a.utr : b.createdAt - a.createdAt));
  const myIds = new Set(Object.keys(mine)),
    myPosts = posts.filter((p) => myIds.has(p.id)).sort((a, b) => b.createdAt - a.createdAt);
  const count = (kind) => open.filter((p) => p.kind === kind).length;
  return (
    <section className="page partners-screen">
      <header className="page-head with-actions">
        <div>
          <p className="eyebrow">Teams of three</p>
          <h1>
            Find a <em>partner.</em>
          </h1>
          <p>
            Need a team, or a third player? Post your UTR here. People who reply get your WhatsApp link; your
            number is never shown on the board.
          </p>
        </div>
        <button
          type="button"
          className="button"
          aria-expanded={posting}
          onClick={() => setPosting((open) => !open)}
        >
          {posting ? 'Close' : 'Post to the board'} <Icon name={posting ? 'close' : 'register'} size={18} />
        </button>
      </header>
      {posting && settings && (
        <PostForm
          service={service}
          settings={settings}
          onPosted={() => {
            setPosting(false);
            setTab('mine');
            setMessage('Posted. Replies will show up under My posts.');
          }}
        />
      )}
      <Message>{message}</Message>
      <div className="toolbar">
        <div className="segmented labelled" role="tablist" aria-label="Partner board">
          <button type="button" role="tab" aria-selected={tab === 'players'} onClick={() => setTab('players')}>
            Players ({count('player')})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'teams'} onClick={() => setTab('teams')}>
            Teams ({count('team')})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'picked'} onClick={() => setTab('picked')}>
            Picked ({pickedPosts.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>
            My posts ({myPosts.length})
          </button>
        </div>
        {tab !== 'mine' && tab !== 'picked' && (
          <div className="toolbar-controls partner-filters">
            <Field
              id="f-from"
              label="UTR from"
              inputMode="decimal"
              placeholder="0.00"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Field
              id="f-to"
              label="UTR to"
              inputMode="decimal"
              placeholder="16.50"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <div className="field">
              <label htmlFor="f-sort">Sort</label>
              <select id="f-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="new">Newest</option>
                <option value="utr">Highest UTR</option>
              </select>
            </div>
          </div>
        )}
      </div>
      {!data && (
        <div className="skeleton-list" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="skeleton-card" />
          ))}
        </div>
      )}
      {data &&
        tab === 'picked' &&
        (pickedPosts.length ? (
          <div className="partner-list">
            {pickedPosts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                mine={myIds.has(p.id)}
                secret={mine[p.id]}
                admin={admin}
                service={service}
                onMessage={setMessage}
              />
            ))}
          </div>
        ) : (
          <EmptyState icon="users" title="Nobody has been picked yet.">
            When a player joins a team, or a team fills its spot, it shows here for {LIMITS.pickedDays} days.
          </EmptyState>
        ))}
      {data &&
        tab !== 'mine' &&
        tab !== 'picked' &&
        (shown.length ? (
          <div className="partner-list">
            {shown.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                mine={myIds.has(p.id)}
                secret={mine[p.id]}
                admin={admin}
                service={service}
                onMessage={setMessage}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon="users"
            title={tab === 'teams' ? 'No team is looking for players yet.' : 'Nobody is available yet.'}
          >
            {open.length
              ? 'Nobody matches this UTR range.'
              : 'Be the first: post to the board and teams will find you.'}
          </EmptyState>
        ))}
      {data &&
        tab === 'mine' &&
        (myPosts.length ? (
          <div className="partner-list">
            {myPosts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                mine
                secret={mine[p.id]}
                admin={admin}
                service={service}
                onMessage={setMessage}
              />
            ))}
          </div>
        ) : (
          <EmptyState icon="users" title="You have no posts.">
            Post to the board and replies will appear here. Use the same phone or browser to see them.
          </EmptyState>
        ))}
      <p className="small partner-foot">
        Already have three players? <Link to="/register">Register your team</Link>. Posts disappear after{' '}
        {LIMITS.expireDays} days.
      </p>
    </section>
  );
}

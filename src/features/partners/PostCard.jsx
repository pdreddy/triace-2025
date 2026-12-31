import { useState } from 'react';
import { loadContacts, ago, waLink } from './model.js';
import { Icon } from '../../components/Icons';
import { formatUtr } from '@traice/core/tournament.js';
import { Field } from '../../components/UI';
import { LIMITS } from '@traice/core/partners.js';
import { Replies } from './Replies.jsx';
import { InterestForm } from './InterestForm.jsx';

function PostCard({ post, secret, mine, admin, service, onMessage }) {
  const [open, setOpen] = useState(false),
    [contact, setContact] = useState(() => loadContacts()[post.id] || null),
    [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false),
    [pickedBy, setPickedBy] = useState('');
  const team = post.kind === 'team',
    picked = post.status === 'picked',
    canManage = mine || admin;
  async function remove() {
    if (!window.confirm('Remove this post?')) return;
    setBusy(true);
    try {
      await service.closePartnerPost({ postId: post.id });
      onMessage('Post removed.');
    } catch (e) {
      onMessage(e.message);
      setBusy(false);
    }
  }
  async function act(fn, done) {
    setBusy(true);
    try {
      await fn();
      onMessage(done);
      setPicking(false);
      setPickedBy('');
    } catch (e) {
      onMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  const markPicked = () =>
    act(
      () => service.markPartnerPicked({ postId: post.id, pickedBy }),
      pickedBy.trim() ? `Marked as picked by ${pickedBy.trim()}.` : 'Marked as picked.',
    );
  const reopen = () =>
    act(() => service.reopenPartnerPost({ postId: post.id }), 'Reopened. It is back on the board.');
  return (
    <article
      className={`partner-card ${team ? 'team' : 'player'}${mine ? ' mine' : ''}${picked ? ' picked' : ''}`}
      aria-label={`${post.firstName}: ${team ? 'team needs a player' : 'available to join a team'}`}
    >
      <header>
        {picked ? (
          <span className="pill picked-pill">
            <Icon name="check" size={14} /> Picked
          </span>
        ) : (
          <span className="pill">{team ? `Team needs ${post.needs} more` : 'Available to join a team'}</span>
        )}
        {mine && <span className="pill mine-pill">Your post</span>}
        <small>{picked ? `picked ${ago(post.pickedAt)}` : ago(post.createdAt)}</small>
      </header>
      <div className="partner-main">
        <div>
          <h3>{post.firstName}</h3>
          <p className="partner-detail">
            Singles {formatUtr(post.singlesUtr)}
            {post.doublesUtr != null ? ` · Doubles ${formatUtr(post.doublesUtr)}` : ''}
          </p>
        </div>
        <div className="partner-utr" aria-label={`Counted UTR ${formatUtr(post.utr)}`}>
          <b>{formatUtr(post.utr)}</b>
          <small>UTR</small>
        </div>
      </div>
      {team && (post.wantMin != null || post.wantMax != null) && (
        <p className="partner-want">
          Looking for UTR {post.wantMin != null ? formatUtr(post.wantMin) : 'any'} –{' '}
          {post.wantMax != null ? formatUtr(post.wantMax) : 'any'}
        </p>
      )}
      {post.note && <p className="partner-note">{post.note}</p>}
      {picked && (
        <p className="partner-picked">
          {team ? 'Spot filled' : 'Joined a team'}
          {post.pickedBy ? (
            <>
              : <b>{post.pickedBy}</b>
            </>
          ) : (
            ''
          )}
        </p>
      )}
      {picking && (
        <div className="pick-form">
          <Field
            id={`pick-${post.id}`}
            label={team ? 'Who was picked? (optional)' : 'Picked by which team? (optional)'}
            maxLength={LIMITS.name}
            value={pickedBy}
            onChange={(e) => setPickedBy(e.target.value)}
            placeholder={team ? 'e.g. Sam' : 'e.g. Ravi’s team'}
            hint="Shown to everyone on the board."
          />
          <div className="card-actions">
            <button type="button" className="button small" disabled={busy} onClick={markPicked}>
              Show as picked
            </button>
            <button type="button" className="secondary small" onClick={() => setPicking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {mine ? (
        <Replies secret={secret} post={post} />
      ) : picked ? null : contact ? (
        <p className="partner-contact">
          <Icon name="check" size={16} /> Details sent.{' '}
          <a
            href={waLink(contact.contact, `Hi ${contact.firstName}, I saw your Triace post and I'm interested.`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Message {contact.firstName} on WhatsApp
          </a>
        </p>
      ) : open ? (
        <InterestForm
          post={post}
          service={service}
          onDone={(r) => {
            setContact({ firstName: r.firstName, contact: r.contact });
            setOpen(false);
            onMessage(`Sent. ${r.firstName} will see your name and number; you can message them on WhatsApp now.`);
          }}
        />
      ) : null}
      <footer>
        {!picked && canManage && !picking && (
          <button type="button" className="secondary small" disabled={busy} onClick={() => setPicking(true)}>
            Mark as picked
          </button>
        )}
        {picked && canManage && (
          <button type="button" className="secondary small" disabled={busy} onClick={reopen}>
            Reopen
          </button>
        )}
        {!picked && !mine && !contact && !open && (
          <button type="button" className="button small" onClick={() => setOpen(true)}>
            I’m interested
          </button>
        )}
        {open && (
          <button type="button" className="secondary small" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
        {admin && (
          <button type="button" className="danger small" disabled={busy} onClick={remove}>
            Remove
          </button>
        )}
        {mine && !admin && (
          <small className="partner-hint">
            Only the admin can remove posts. It also disappears by itself after {LIMITS.expireDays} days.
          </small>
        )}
        {post.interested > 0 && <small>{post.interested} interested</small>}
      </footer>
    </article>
  );
}

export { PostCard };

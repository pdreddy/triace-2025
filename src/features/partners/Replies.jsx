import { ago, waLink } from './model.js';
import { Icon } from '../../components/Icons';

function Replies({ secret, post }) {
  const replies = Object.values(secret?.interests || {}).sort((a, b) => b.at - a.at);
  if (!replies.length)
    return (
      <p className="small muted">
        No replies yet. When someone is interested you will see their name and WhatsApp number here.
      </p>
    );
  return (
    <ul className="replies">
      {replies.map((r) => (
        <li key={r.id}>
          <div>
            <b>{r.name}</b>
            <small>{ago(r.at)}</small>
            {r.message && <p>“{r.message}”</p>}
          </div>
          <a
            className="button small"
            href={waLink(
              r.whatsapp,
              `Hi ${r.name}, thanks for your interest in my Triace post (${post.kind === 'team' ? 'team needs a player' : 'looking for a team'}).`,
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="chat" size={16} /> WhatsApp
          </a>
        </li>
      ))}
    </ul>
  );
}

export { Replies };

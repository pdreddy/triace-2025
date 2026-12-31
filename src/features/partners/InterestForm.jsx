import { useState } from 'react';
import { saveContact } from './model.js';
import { Field, Message } from '../../components/UI';
import { LIMITS } from '@traice/core/partners.js';

function InterestForm({ post, service, onDone }) {
  const [form, setForm] = useState({ name: '', whatsapp: '', message: '' }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const set = (key) => (e) => setForm((old) => ({ ...old, [key]: e.target.value }));
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await service.expressInterest({ postId: post.id, ...form });
      saveContact(post.id, { firstName: r.firstName, contact: r.contact });
      onDone(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="interest-form" onSubmit={submit} aria-label={`Show interest in ${post.firstName}`}>
      <Field
        id={`i-name-${post.id}`}
        label="Your first name"
        autoComplete="given-name"
        maxLength={LIMITS.name}
        value={form.name}
        onChange={set('name')}
        required
      />
      <Field
        id={`i-wa-${post.id}`}
        label="Your WhatsApp number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="+15551234567"
        value={form.whatsapp}
        onChange={set('whatsapp')}
        required
        hint="Only the person who posted sees this."
      />
      <Field
        id={`i-msg-${post.id}`}
        label="Message (optional)"
        maxLength={LIMITS.message}
        value={form.message}
        onChange={set('message')}
        placeholder="e.g. I play evenings and weekends"
      />
      <Message error>{error}</Message>
      <button className="button small" disabled={busy}>
        {busy ? 'Sending…' : 'Send my details'}
      </button>
    </form>
  );
}

export { InterestForm };

import { useState } from 'react';
import { parseUtr, formatUtr } from '@traice/core/tournament.js';
import { toUtr } from './model.js';
import { Field, Message } from '../../components/UI';
import { LIMITS } from '@traice/core/partners.js';

function PostForm({ service, settings, onPosted }) {
  const empty = {
    kind: 'player',
    firstName: '',
    singles: '',
    doubles: '',
    note: '',
    whatsapp: '',
    needs: '1',
    wantMin: '',
    wantMax: '',
    consent: false,
  };
  const [form, setForm] = useState(empty),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const set = (key) => (e) =>
    setForm((old) => ({ ...old, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const team = form.kind === 'team';
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        kind: form.kind,
        firstName: form.firstName.trim(),
        singlesUtr: parseUtr(form.singles),
        doublesUtr: toUtr(form.doubles),
        note: form.note,
        whatsapp: form.whatsapp.trim(),
      };
      if (team)
        Object.assign(payload, {
          needs: Number(form.needs),
          wantMin: toUtr(form.wantMin),
          wantMax: toUtr(form.wantMax),
        });
      await service.createPartnerPost(payload);
      setForm(empty);
      onPosted();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card partner-form" onSubmit={submit} aria-label="Post to the partner board">
      <fieldset className="kind-choice">
        <legend>I want to…</legend>
        <label className={!team ? 'on' : ''}>
          <input type="radio" name="kind" value="player" checked={!team} onChange={set('kind')} />{' '}
          <span>
            <b>Join a team</b>
            <small>I’m available and need a team</small>
          </span>
        </label>
        <label className={team ? 'on' : ''}>
          <input type="radio" name="kind" value="team" checked={team} onChange={set('kind')} />{' '}
          <span>
            <b>Find players</b>
            <small>My team needs a player</small>
          </span>
        </label>
      </fieldset>
      <div className="form-grid">
        <Field
          id="p-name"
          label="Your first name"
          autoComplete="given-name"
          maxLength={LIMITS.name}
          value={form.firstName}
          onChange={set('firstName')}
          required
        />
        <Field
          id="p-wa"
          label="Your WhatsApp number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+15551234567"
          value={form.whatsapp}
          onChange={set('whatsapp')}
          required
          hint="Never shown on the board."
        />
        <Field
          id="p-singles"
          label={team ? 'Your singles UTR' : 'Singles UTR'}
          inputMode="decimal"
          placeholder="e.g. 6.25"
          value={form.singles}
          onChange={set('singles')}
          required
          hint={`${formatUtr(settings.minPlayerUtr)}–${formatUtr(settings.maxPlayerUtr)}`}
        />
        <Field
          id="p-doubles"
          label="Doubles UTR (optional)"
          inputMode="decimal"
          placeholder="e.g. 6.80"
          value={form.doubles}
          onChange={set('doubles')}
        />
      </div>
      {team && (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="p-needs">Players you still need</label>
            <select id="p-needs" value={form.needs} onChange={set('needs')}>
              <option value="1">1 (we have 2)</option>
              <option value="2">2 (we have 1)</option>
            </select>
          </div>
          <Field
            id="p-min"
            label="Lowest UTR you want"
            inputMode="decimal"
            placeholder="optional"
            value={form.wantMin}
            onChange={set('wantMin')}
          />
          <Field
            id="p-max"
            label="Highest UTR you want"
            inputMode="decimal"
            placeholder="optional"
            value={form.wantMax}
            onChange={set('wantMax')}
          />
        </div>
      )}
      <Field
        id="p-note"
        label="Note (optional)"
        maxLength={LIMITS.note}
        placeholder={team ? 'e.g. We play Saturday mornings' : 'e.g. Free weekday evenings, happy to play doubles'}
        value={form.note}
        onChange={set('note')}
        hint={`${form.note.length}/${LIMITS.note} · no links`}
      />
      <label className="checkbox">
        <input type="checkbox" checked={form.consent} onChange={set('consent')} />
        <span>
          I agree to show my name and UTR on this page. My WhatsApp number is shared only with people who reply.
        </span>
      </label>
      <Message error>{error}</Message>
      <button className="button" disabled={busy || !form.consent}>
        {busy ? 'Posting…' : 'Post to the board'}
      </button>
    </form>
  );
}

export { PostForm };

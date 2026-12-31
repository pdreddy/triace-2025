import { PLAYERS } from './model.js';
import { Field } from '../../components/UI';

function PlayerFields({ step, players, change, lookup, whatsappPhone, setWhatsappPhone, utrLimits }) {
  return (
    <>
      {PLAYERS.map((p, i) => (
        <section key={p.key} className={`step-panel card${step === i + 1 ? ' on' : ''}`}>
          <div className="card-head">
            <h2>
              <span className="player-num">0{i + 1}</span>
              {p.title}
            </h2>
            <span className="pill">{p.note}</span>
          </div>
          <Field
            id={`${p.key}-name`}
            label={p.label}
            value={players[p.key].name}
            onChange={(e) => {
              change(p.key, 'name', e.target.value);
              if (players[p.key].pprc) change(p.key, 'pprc', null);
            }}
            required
            maxLength={p.max}
            autoComplete={p.autoComplete}
            placeholder={p.placeholder}
          />
          {p.key !== 'captain' && lookup(p.key)}
          {p.key === 'captain' && (
            <Field
              id="captain-lastname"
              label="Captain last name (private)"
              value={players.captain.lastName}
              onChange={(e) => change('captain', 'lastName', e.target.value)}
              required
              maxLength={40}
              autoComplete="family-name"
              placeholder="Last name"
              hint="Never shown publicly. It is used to create your team login."
            />
          )}
          {p.key === 'captain' && lookup('captain')}
          {p.key === 'captain' && (
            <Field
              id="captain-whatsapp"
              label="Captain WhatsApp number (private)"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+15551234567"
              hint="Include country code. This is visible to the team owner and admin, never on public pages."
              value={whatsappPhone}
              onChange={(e) => setWhatsappPhone(e.target.value)}
              required
              maxLength={25}
            />
          )}
          {p.key !== 'captain' && (
            <Field
              id={`${p.key}-whatsapp`}
              label={`${p.title} WhatsApp number (private)`}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="+15551234567"
              hint="Include country code. This is visible to the team owner and admin, never on public pages."
              value={players[p.key].phone}
              onChange={(e) => change(p.key, 'phone', e.target.value)}
              required
              maxLength={25}
            />
          )}
          <div className="ratings">
            <Field
              id={`${p.key}-utr`}
              label="UTR / singles UTR"
              value={players[p.key].singles}
              onChange={(e) => change(p.key, 'singles', e.target.value)}
              required
              type="number"
              inputMode="decimal"
              step="0.01"
              min={utrLimits.min}
              max={utrLimits.max}
              placeholder="e.g. 6.50"
            />
            <Field
              id={`${p.key}-doubles`}
              label="Doubles UTR (optional)"
              value={players[p.key].doubles}
              onChange={(e) => change(p.key, 'doubles', e.target.value)}
              type="number"
              inputMode="decimal"
              step="0.01"
              min={utrLimits.min}
              max={utrLimits.max}
              placeholder="If applicable"
            />
          </div>
        </section>
      ))}
    </>
  );
}

export { PlayerFields };

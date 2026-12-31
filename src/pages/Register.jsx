import { useTournament } from '../hooks/useTournament';
import { useRulesAccess } from '../hooks/useRulesAccess';
import { useState, useRef, useEffect } from 'react';
import { emptyPlayers, STEPS } from '../features/registration/model.js';
import { registrationWindow } from '../config/calendar.js';
import {
  DEFAULT_TIERS,
  orderedTiers,
  UTR_GAP_LIMIT,
  parseUtr,
  playerUtr,
  assignTier,
  assignSelectedTier,
  validateRegistration,
} from '@traice/core/tournament.js';
import PprcLookup from '../components/PprcLookup';
import { Success } from '../features/registration/Success.jsx';
import { Link } from 'react-router-dom';
import { EarlyBirdCard } from '../components/EarlyBird';
import { Icon } from '../components/Icons';
import { TierSelection } from '../features/registration/TierSelection.jsx';
import { PlayerFields } from '../features/registration/PlayerFields.jsx';
import { Message } from '../components/UI';
import { TeamPreview } from '../features/registration/TeamPreview.jsx';

export default function Register() {
  const { data, service, user, connected, error: loadError } = useTournament();
  const { accepted } = useRulesAccess();
  const [players, setPlayers] = useState(emptyPlayers),
    [whatsappPhone, setWhatsappPhone] = useState(''),
    [selectedTier, setSelectedTier] = useState('higher'),
    [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(null),
    [step, setStep] = useState(0);
  const id = useRef(crypto.randomUUID()),
    form = useRef(null);
  const settings = data?.settings,
    window0 = registrationWindow(settings, data?.calendar),
    config = settings ? data?.tierConfig || {} : DEFAULT_TIERS,
    active = orderedTiers(config, true),
    gap = data?.leagueRules?.utrGapLimit ?? UTR_GAP_LIMIT;
  let combined = 0,
    complete = true;
  for (const value of Object.values(players)) {
    try {
      if (!value.singles) {
        complete = false;
        continue;
      }
      const singles = parseUtr(value.singles),
        doubles = value.doubles ? parseUtr(value.doubles) : null;
      if (
        singles < (settings?.minPlayerUtr ?? 1) ||
        singles > (settings?.maxPlayerUtr ?? 1650) ||
        (doubles !== null &&
          (doubles < (settings?.minPlayerUtr ?? 1) || doubles > (settings?.maxPlayerUtr ?? 1650)))
      )
        complete = false;
      combined += playerUtr(singles, doubles, gap);
    } catch {
      complete = false;
    }
  }
  const highest = complete ? assignTier(combined, config) : null;
  const assigned = complete ? assignSelectedTier(combined, config, selectedTier) : null;
  useEffect(() => {
    if (complete && highest && !assigned) setSelectedTier('higher');
  }, [complete, highest, assigned]);
  const eligibleTiers = complete ? active.filter((t) => assignSelectedTier(combined, config, t.id)) : [];
  const goatShortfall =
    complete && config.goat?.active && combined < config.goat.minCombinedUtr
      ? config.goat.minCombinedUtr - combined
      : 0;
  const assignedLabel = assigned
    ? selectedTier === 'both'
      ? 'GOAT + Rising'
      : config[assigned].name
    : complete
      ? highest
        ? 'Choose an eligible tier or allow Rising fallback'
        : 'No eligible active tier'
      : 'Add all three UTR values';
  // Every reason the Register button is off, in the order a visitor can act on them.
  const blockers = [
    !connected && 'Connecting to the tournament server…',
    connected &&
      !data &&
      (loadError ? `Tournament data could not be loaded: ${loadError}` : 'Loading tournament settings…'),
    data &&
      !settings &&
      (loadError ? `Registration setup is unavailable: ${loadError}` : 'Opening tournament registration…'),
    settings && !window0.open && window0.reason,
    data && settings && !active.length && 'No tier is open for registration. An admin must activate a tier.',
    !user?.uid && 'Signing you in…',
  ].filter(Boolean);
  // Suggestions from the shared PPRC list. The captain's name field holds only a first name, so the captain is looked up by first and last name together.
  const lookup = (key) => (
    <PprcLookup
      query={key === 'captain' ? `${players.captain.name} ${players.captain.lastName}` : players[key].name}
      linked={players[key].pprc}
      onUnlink={() => change(key, 'pprc', null)}
      onPick={(found) =>
        setPlayers((old) => ({
          ...old,
          [key]: {
            ...old[key],
            pprc: found,
            name: key === 'captain' ? found.name.split(' ')[0] : found.name,
            ...(key === 'captain' ? { lastName: found.name.split(' ').slice(1).join(' ') } : {}),
            ...(found.singles
              ? { singles: found.singles.toFixed(2), doubles: found.doubles ? found.doubles.toFixed(2) : '' }
              : {}),
          },
        }))
      }
    />
  );
  const filled = (key) =>
    !!players[key].name.trim() &&
    !!players[key].singles &&
    (key !== 'captain' || !!players.captain.lastName.trim());
  const stepDone = [
    true,
    filled('captain') && !!whatsappPhone.trim(),
    filled('ace1') && !!players.ace1.phone.trim(),
    filled('ace2') && !!players.ace2.phone.trim(),
    consent,
  ];
  const utrLimits = { min: (settings?.minPlayerUtr || 1) / 100, max: (settings?.maxPlayerUtr || 1650) / 100 };
  function change(key, field, value) {
    setPlayers((old) => ({ ...old, [key]: { ...old[key], [field]: value } }));
    setError('');
    setSuccess(null);
  }
  function next() {
    const panel = form.current.querySelector('.step-panel.on'),
      invalid = [...panel.querySelectorAll('input')].find((i) => !i.checkValidity());
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    setStep((old) => Math.min(STEPS.length - 1, old + 1));
  }
  function jump(index) {
    setStep(index);
    form.current?.querySelectorAll('.step-panel')[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!settings || !connected || !user?.uid) {
      setError('Registration is not connected. Please wait or contact the admin.');
      return;
    }
    setError('');
    setSuccess(null);
    try {
      const payload = {
        teamId: id.current,
        whatsappPhone,
        ace1Phone: players.ace1.phone,
        ace2Phone: players.ace2.phone,
        selectedTier,
        consent,
        rulesAccepted: accepted,
      };
      const links = Object.fromEntries(
        Object.entries(players)
          .filter(([, value]) => value.pprc)
          .map(([key, value]) => [key, value.pprc.id]),
      );
      if (Object.keys(links).length) payload.pprcIds = links;
      for (const [key, value] of Object.entries(players))
        payload[key] = {
          [key === 'captain' ? 'firstName' : 'fullName']: value.name.trim(),
          ...(key === 'captain' ? { lastName: value.lastName.trim() } : {}),
          singlesUtr: parseUtr(value.singles),
          doublesUtr: value.doubles.trim() ? parseUtr(value.doubles) : null,
        };
      validateRegistration(payload, settings, config, gap);
      setBusy(true);
      setSuccess({ ...(await service.register(payload)), captainName: payload.captain.firstName });
      setPlayers(emptyPlayers());
      setWhatsappPhone('');
      setConsent(false);
      setStep(0);
      id.current = crypto.randomUUID();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (success) return <Success result={success} config={config} onAgain={() => setSuccess(null)} />;
  const tierLocked = (t) => complete && !assignSelectedTier(combined, config, t.id);
  const goatFallback = selectedTier === 'goat_fallback_rising';
  const fallbackAvailable =
    !!config.goat?.active && !!config.rising?.active && (!complete || ['goat', 'rising'].includes(highest));
  return (
    <section className="register-screen">
      <header className="page-head">
        <p className="eyebrow">Three players. One team.</p>
        <h1>
          Build your <em>trio.</em>
        </h1>
        <p>Pick your tier, add your three players, and see where your team lands as you type.</p>
        <p className="small">
          Don’t have three players yet? <Link to="/partners">Find a partner</Link>.
        </p>
      </header>
      <EarlyBirdCard />
      <ol className="step-rail" aria-label="Registration steps">
        {STEPS.map((label, i) => {
          const done = stepDone[i] && i > 0;
          return (
            <li key={label}>
              <button
                type="button"
                className={`${step === i ? 'current' : ''}${done ? ' done' : ''}`}
                onClick={() => jump(i)}
              >
                <span>{done ? <Icon name="check" size={14} /> : i + 1}</span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="register-grid">
        <form ref={form} onSubmit={submit} aria-label="Team registration">
          <fieldset disabled={busy}>
            <TierSelection
              step={step}
              settings={settings}
              loadError={loadError}
              active={active}
              complete={complete}
              tierLocked={tierLocked}
              goatShortfall={goatShortfall}
              selectedTier={selectedTier}
              setSelectedTier={setSelectedTier}
              highest={highest}
              config={config}
              goatFallback={goatFallback}
              fallbackAvailable={fallbackAvailable}
            />
            <PlayerFields
              step={step}
              players={players}
              change={change}
              lookup={lookup}
              whatsappPhone={whatsappPhone}
              setWhatsappPhone={setWhatsappPhone}
              utrLimits={utrLimits}
            />
            <div className={`step-panel card${step === 4 ? ' on' : ''}`}>
              <div className="card-head">
                <h2>Confirm &amp; register</h2>
              </div>
              <p className="confirmed">
                <Icon name="check" size={16} /> Tournament rules accepted in this session.{' '}
                <Link to="/triace">Review rules</Link>
              </p>
              <label className="checkbox">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
                <span>
                  I have permission to register these players and publish the captain’s first name and all three
                  UTR values. All three WhatsApp numbers stay private to the team owner and admin. Ace names are
                  public only when the admin turns masking off.
                </span>
              </label>
              <Message error>{error}</Message>
              <button
                className="button block"
                disabled={
                  busy ||
                  !settings?.registrationEnabled ||
                  !window0.open ||
                  !connected ||
                  !user?.uid ||
                  !active.length
                }
              >
                {busy ? 'Saving registration…' : 'Register team ↗'}
              </button>
            </div>
            <div className="step-nav">
              <button type="button" className="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
                <Icon name="back" size={16} /> Back
              </button>
              <span>
                Step {step + 1} of {STEPS.length}
              </span>
              {step < STEPS.length - 1 ? (
                <button type="button" className="button" onClick={next}>
                  Next <Icon name="arrow" size={16} />
                </button>
              ) : (
                <span className="step-nav-spacer" />
              )}
            </div>
          </fieldset>
        </form>
        <TeamPreview
          combined={combined}
          selectedTier={selectedTier}
          assignedLabel={assignedLabel}
          complete={complete}
          eligibleTiers={eligibleTiers}
          goatShortfall={goatShortfall}
          active={active}
          filled={filled}
          players={players}
          gap={gap}
          blockers={blockers}
        />
      </div>
    </section>
  );
}

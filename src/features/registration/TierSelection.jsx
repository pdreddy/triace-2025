import { TierOption } from './TierOption.jsx';
import { tierTone } from '../../components/UI';
import { formatUtr } from '@traice/core/tournament.js';

function TierSelection({
  step,
  settings,
  loadError,
  active,
  complete,
  tierLocked,
  goatShortfall,
  selectedTier,
  setSelectedTier,
  highest,
  config,
  goatFallback,
  fallbackAvailable,
}) {
  return (
    <>
      <div className={`step-panel card${step === 0 ? ' on' : ''}`} role="group" aria-label="Choose your tier">
        <div className="card-head stacked">
          <h2>Choose your tier</h2>
          <p className="small">
            Automatic placement is selected by default: we use your combined UTR to place you in the highest
            eligible tier. Choose another preference only if you want it. GOAT only never moves to Rising because
            of team count.
          </p>
        </div>
        {!settings && (
          <p className="small note">
            {loadError ? `Registration setup is unavailable: ${loadError}` : 'Opening tournament registration…'}
          </p>
        )}
        {settings && !active.length && (
          <p className="small note">Registration is currently closed because no tiers are active.</p>
        )}
        <div className="tier-options">
          {active.map((t) => (
            <TierOption
              key={t.id}
              value={t.id}
              tone={tierTone(t.id)}
              title={t.id === 'goat' ? `${t.name} only` : t.id === 'rising' ? `${t.name} only` : t.name}
              art={['goat', 'rising'].includes(t.id) ? `/${t.id}-tier.webp` : null}
              detail={`${formatUtr(t.minCombinedUtr)}–${formatUtr(t.maxCombinedUtr)} combined UTR${t.id === 'goat' ? ' · Never moved to Rising for low team count' : ''}`}
              eligibility={
                complete
                  ? tierLocked(t)
                    ? t.id === 'goat' && goatShortfall
                      ? `Need ${formatUtr(goatShortfall)} more combined UTR`
                      : 'Not eligible at your current UTR'
                    : 'Your team is UTR eligible'
                  : 'Enter all three UTRs to check eligibility'
              }
              selected={selectedTier === t.id}
              disabled={tierLocked(t)}
              onSelect={() => setSelectedTier(t.id)}
            />
          ))}
          <TierOption
            value="both"
            tone="both"
            title="GOAT + Rising"
            detail={
              complete && highest !== 'goat'
                ? 'Only for teams that qualify for GOAT'
                : 'Enter both tiers when your team qualifies for GOAT'
            }
            selected={selectedTier === 'both'}
            disabled={!config.goat?.active || !config.rising?.active || (complete && highest !== 'goat')}
            onSelect={() => setSelectedTier('both')}
          />
          <TierOption
            value="higher"
            tone="higher"
            title="Automatic placement (recommended)"
            detail="We use your combined UTR to select the highest eligible tier"
            selected={selectedTier === 'higher'}
            disabled={complete && !highest}
            onSelect={() => setSelectedTier('higher')}
          />
        </div>
        {config.goat?.active && config.rising?.active && (
          <label className="tier-fallback checkbox">
            <input
              type="checkbox"
              checked={goatFallback}
              disabled={!fallbackAvailable}
              onChange={(e) =>
                setSelectedTier(
                  e.target.checked ? 'goat_fallback_rising' : highest === 'goat' || !complete ? 'goat' : 'rising',
                )
              }
            />
            <span>
              <strong>GOAT preferred; Rising is okay if our UTR does not qualify for GOAT.</strong>
              <small>
                This enters one tier only. If you qualify for GOAT, you stay in GOAT regardless of team count.
              </small>
            </span>
          </label>
        )}
      </div>
    </>
  );
}

export { TierSelection };

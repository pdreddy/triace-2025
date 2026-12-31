import { SectionTitle } from './SectionTitle.jsx';
import { Field, Message } from '../../components/UI';
import { toUtr } from './configuration.js';
import { orderedTiers } from '@traice/core/tournament.js';

function ConfigurationForm({
  save,
  busy,
  connected,
  data,
  draft,
  editSettings,
  removeTier,
  editTier,
  newId,
  setNewId,
  addTier,
  dirty,
  reload,
}) {
  return (
    <>
      <form id="tournament-configuration" onSubmit={save} aria-label="Tournament configuration">
        <fieldset disabled={busy || !connected || !data}>
          <SectionTitle id="settings" num="01">
            Registration &amp; privacy
          </SectionTitle>
          <div className="card pane pane-settings">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.settings.registrationEnabled}
                onChange={(e) => editSettings('registrationEnabled', e.target.checked)}
              />
              <span>Registration enabled</span>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.settings.aceNameMaskingEnabled}
                onChange={(e) => editSettings('aceNameMaskingEnabled', e.target.checked)}
              />
              <span>Ace-name masking enabled</span>
            </label>
            <p className="small note">
              When enabled, Ace names are hidden on public lists. Turn it off and save to publish both names
              immediately; turn it on and save to hide them again. Registrations made before the current
              name-publication consent stay masked.
            </p>
            <div className="ratings">
              <Field
                id="individual-min"
                label="Minimum individual UTR"
                type="number"
                min="0.01"
                max="16.5"
                step="0.01"
                required
                value={draft.settings.minPlayerUtr / 100 || ''}
                onChange={(e) => editSettings('minPlayerUtr', toUtr(e.target.value))}
              />
              <Field
                id="individual-max"
                label="Maximum individual UTR"
                type="number"
                min="0.01"
                max="16.5"
                step="0.01"
                required
                value={draft.settings.maxPlayerUtr / 100 || ''}
                onChange={(e) => editSettings('maxPlayerUtr', toUtr(e.target.value))}
              />
            </div>
          </div>

          <SectionTitle id="tiers" num="02">
            Tier configuration
          </SectionTitle>
          <p className="small note pane pane-tiers">
            Order 1 is highest. A team qualifying for a higher tier may choose any lower active tier. Deactivate a
            tier and recalculate before removing a tier with teams.
          </p>
          <div className="tier-editors pane pane-tiers">
            {orderedTiers(draft.tierConfig).map((tier) => (
              <section className="card" key={tier.id}>
                <div className="card-head">
                  <h3>Tier: {tier.id}</h3>
                  <button className="danger" type="button" onClick={() => removeTier(tier.id)}>
                    Remove {tier.id}
                  </button>
                </div>
                <Field
                  id={`${tier.id}-name`}
                  label="Tier name"
                  value={tier.name}
                  maxLength="50"
                  required
                  onChange={(e) => editTier(tier.id, 'name', e.target.value)}
                />
                <div className="ratings">
                  <Field
                    id={`${tier.id}-min`}
                    label="Minimum combined UTR"
                    type="number"
                    min="0.01"
                    max="49.5"
                    step="0.01"
                    required
                    value={tier.minCombinedUtr / 100 || ''}
                    onChange={(e) => editTier(tier.id, 'minCombinedUtr', toUtr(e.target.value))}
                  />
                  <Field
                    id={`${tier.id}-max`}
                    label="Maximum combined UTR"
                    type="number"
                    min="0.01"
                    max="49.5"
                    step="0.01"
                    required
                    value={tier.maxCombinedUtr / 100 || ''}
                    onChange={(e) => editTier(tier.id, 'maxCombinedUtr', toUtr(e.target.value))}
                  />
                </div>
                <Field
                  id={`${tier.id}-order`}
                  label="Priority order (1 = highest)"
                  type="number"
                  min="1"
                  max="999"
                  required
                  value={tier.sortOrder || ''}
                  onChange={(e) => editTier(tier.id, 'sortOrder', Number(e.target.value))}
                />
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={tier.active}
                    onChange={(e) => editTier(tier.id, 'active', e.target.checked)}
                  />
                  <span>{tier.id} active</span>
                </label>
              </section>
            ))}
          </div>
          <div className="add-tier pane pane-tiers">
            <Field
              id="new-tier-id"
              label="New tier ID"
              placeholder="e.g. premier"
              value={newId}
              onChange={(e) => setNewId(e.target.value)}
            />
            <button
              className="secondary"
              type="button"
              disabled={Object.keys(draft.tierConfig).length >= 20}
              onClick={addTier}
            >
              Add tier +
            </button>
          </div>

          {dirty && data?.configRevision !== draft.expectedRevision && (
            <Message error>Another admin updated the configuration. Reload before saving.</Message>
          )}
          <div className="actions pane pane-settings pane-tiers">
            <button className="button" type="submit">
              {busy ? 'Saving…' : 'Save configuration ↗'}
            </button>
            <button className="secondary" type="button" onClick={reload}>
              Reload saved settings
            </button>
          </div>
        </fieldset>
      </form>
    </>
  );
}

export { ConfigurationForm };

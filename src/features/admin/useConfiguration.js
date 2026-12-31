import { useEffect, useState } from 'react';
import { validateSettings, validateTierConfig } from '@traice/core/tournament.js';
import { draftFrom } from './configuration.js';

export function useConfiguration({ data, teams, service, action, setError, setMessage }) {
  const [draft, setDraft] = useState(() => draftFrom(data)),
    [dirty, setDirty] = useState(false);
  const [newId, setNewId] = useState('');
  useEffect(() => {
    if (data && !dirty && (data.configRevision || 0) >= draft.expectedRevision) setDraft(draftFrom(data));
  }, [data, dirty, draft.expectedRevision]);
  function editSettings(key, value) {
    setDraft((old) => ({ ...old, settings: { ...old.settings, [key]: value } }));
    setDirty(true);
  }
  function editTier(id, key, value) {
    setDraft((old) => ({
      ...old,
      tierConfig: { ...old.tierConfig, [id]: { ...old.tierConfig[id], [key]: value } },
    }));
    setDirty(true);
  }
  function save(event) {
    event.preventDefault();
    return action(async () => {
      validateSettings(draft.settings);
      validateTierConfig(draft.tierConfig);
      const result = await service.saveConfiguration(draft);
      setDraft((old) => ({ ...old, expectedRevision: result.configRevision }));
      setDirty(false);
      setMessage('Rules saved. Public name visibility updates immediately; recalculate tiers if ranges changed.');
    });
  }
  function reload() {
    setDraft(draftFrom(data));
    setDirty(false);
    setError('');
  }
  function addTier() {
    setError('');
    const id = newId.trim().toLowerCase();
    if (
      !/^[a-z][a-z0-9_-]{0,39}$/.test(id) ||
      ['higher', 'both', 'goat_fallback_rising', 'constructor', 'prototype'].includes(id) ||
      Object.hasOwn(draft.tierConfig, id)
    ) {
      setError('Choose a unique lowercase tier ID, starting with a letter.');
      return;
    }
    const sortOrder = Math.max(0, ...Object.values(draft.tierConfig).map((t) => t.sortOrder)) + 1;
    setDraft((old) => ({
      ...old,
      tierConfig: {
        ...old.tierConfig,
        [id]: { name: 'New Tier', minCombinedUtr: 1, maxCombinedUtr: 4950, sortOrder, active: false },
      },
    }));
    setDirty(true);
    setNewId('');
  }
  function removeTier(id) {
    if (Object.values(teams).some((team) => (team.listedTiers || [team.assignedTier]).includes(id))) {
      setError('This tier still has teams. Deactivate it, save, and recalculate before removing it.');
      return;
    }
    setDraft((old) => {
      const tierConfig = { ...old.tierConfig };
      delete tierConfig[id];
      return { ...old, tierConfig };
    });
    setDirty(true);
  }
  return { draft, dirty, save, editSettings, editTier, newId, setNewId, addTier, removeTier, reload };
}

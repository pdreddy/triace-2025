import { DEFAULT_SETTINGS, DEFAULT_TIERS, parseUtr } from '@traice/core/tournament.js';

// One section at a time. "setup" holds Registration & privacy, Tiers and the early bird; "all" shows everything on one long page.
const SECTIONS = [
  { id: 'overview', label: 'Overview', short: 'Overview' },
  { id: 'teams', label: 'Teams', short: 'Teams' },
  { id: 'pprc', label: 'PPRC players', short: 'PPRC' },
  { id: 'calendar', label: 'Dates & schedule', short: 'Dates' },
  { id: 'league', label: 'League & results', short: 'League' },
  { id: 'setup', label: 'Setup', short: 'Setup' },
  { id: 'admins', label: 'Administrators', short: 'Admins' },
  { id: 'all', label: 'All sections', short: 'All' },
];
const TAB_KEY = 'traice.admin.tab',
  VIEW_KEY = 'traice.admin.teamsView';
const savedChoice = (key, allowed, fallback) => {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
};
const draftFrom = (data) => ({
  settings: { ...(data?.settings || DEFAULT_SETTINGS) },
  tierConfig: structuredClone(data?.settings ? data.tierConfig || {} : DEFAULT_TIERS),
  expectedRevision: data?.configRevision || 0,
});
const listedIn = (team) => team.listedTiers || [team.assignedTier || 'unassigned'];
const toUtr = (value) => {
  try {
    return parseUtr(value);
  } catch {
    return 0;
  }
};

export { toUtr, listedIn, draftFrom, savedChoice, TAB_KEY, SECTIONS, VIEW_KEY };

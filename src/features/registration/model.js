import { UTR_GAP_LIMIT, parseUtr, playerUtr } from '@traice/core/tournament.js';

const PLAYERS = [
  {
    key: 'captain',
    title: 'Captain',
    note: 'First name public',
    label: 'Captain first name',
    placeholder: 'First name only',
    max: 40,
    autoComplete: 'given-name',
  },
  {
    key: 'ace1',
    title: 'Ace 1',
    note: 'Full name private',
    label: 'Ace 1 full name',
    placeholder: 'Full name',
    max: 80,
    autoComplete: 'off',
  },
  {
    key: 'ace2',
    title: 'Ace 2',
    note: 'Full name private',
    label: 'Ace 2 full name',
    placeholder: 'Full name',
    max: 80,
    autoComplete: 'off',
  },
];
const STEPS = ['Tier', 'Captain', 'Ace 1', 'Ace 2', 'Confirm'];
const emptyPlayers = () =>
  Object.fromEntries(
    PLAYERS.map((p) => [p.key, { name: '', lastName: '', phone: '', singles: '', doubles: '', pprc: null }]),
  );
// Counted rating for the live preview, using the same gap rule as the server (playerUtr).
function rating(player, gap = UTR_GAP_LIMIT) {
  try {
    const singles = player.singles ? parseUtr(player.singles) : 0,
      doubles = player.doubles ? parseUtr(player.doubles) : null;
    if (!singles) return { value: doubles || 0, averaged: false };
    return {
      value: playerUtr(singles, doubles, gap),
      averaged: doubles != null && Math.abs(singles - doubles) > gap,
    };
  } catch {
    return { value: 0, averaged: false };
  }
}

export { PLAYERS, rating, emptyPlayers, STEPS };

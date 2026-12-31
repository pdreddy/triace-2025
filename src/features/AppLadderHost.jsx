// Gives the ladder package (@ladder/web) what it needs from this app: the data service, the signed-in user, the PPRC
// lookup and the Ladder 2026 results. See packages/ladder-web/src/host.jsx for the contract.
import { useMemo } from 'react';
import { LadderHostProvider } from '@ladder/web/host.jsx';
import { useTournament } from '../hooks/useTournament';
import PprcLookup from '../components/PprcLookup';
import results from '../../scripts/migration/ladder-2026.psv?raw';
import decisions from '../../scripts/migration/name-decisions.json';

const ladder2026 = { results, decisions };

export default function AppLadderHost({ children }) {
  const { service, user, data } = useTournament();
  const practice = data?.ladderPractice;
  const host = useMemo(() => ({ service, user, practice, PprcLookup, ladder2026 }), [service, user, practice]);
  return <LadderHostProvider host={host}>{children}</LadderHostProvider>;
}

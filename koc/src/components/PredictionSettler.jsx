import { useEffect, useRef, useState } from 'react';

import useAppStore from '../store/appStore';
import { useUserAccount } from '../contexts/UserAccountContext';
import { subscribePredictions, settleOpenPredictions } from '../services/PredictionService';

// Settles the signed-in player's open bets as soon as their client sees a decided
// result — from anywhere in the app, not just the Play/Schedule pages. Settlement
// is owner-scoped (only the bettor can write their own predictions + award their
// own coins), so this runs on the bettor's own session. A re-entrancy guard stops
// two overlapping passes from double-awarding a win. Renders nothing.
export default function PredictionSettler() {
  const { account } = useUserAccount();
  const uid = account?.uid;
  const matches = useAppStore((s) => s.matches);
  const [predictions, setPredictions] = useState([]);
  const runningRef = useRef(false);

  useEffect(() => {
    if (!uid) { setPredictions([]); return undefined; }
    return subscribePredictions(uid, setPredictions);
  }, [uid]);

  useEffect(() => {
    if (!uid || runningRef.current) return;
    if (!predictions.some((p) => p.status === 'open')) return;
    runningRef.current = true;
    settleOpenPredictions(uid, predictions, matches)
      .catch(() => {})
      .finally(() => { runningRef.current = false; });
  }, [uid, predictions, matches]);

  return null;
}

import { useState, useEffect } from 'react';
import { fetchPlayer } from '../../services/pprc';

// The profile of one PPRC player, loaded once (null while loading or when it cannot be read).
export function usePprcProfile(playerId) {
  const [state, setState] = useState({ loading: !!playerId, profile: null, error: '' });
  useEffect(() => {
    if (!playerId) {
      setState({ loading: false, profile: null, error: '' });
      return undefined;
    }
    let live = true;
    setState({ loading: true, profile: null, error: '' });
    fetchPlayer(playerId)
      .then((profile) => live && setState({ loading: false, profile, error: '' }))
      .catch((e) => live && setState({ loading: false, profile: null, error: e.message }));
    return () => {
      live = false;
    };
  }, [playerId]);
  return state;
}

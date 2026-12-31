import { useEffect, useState } from 'react';
import { fetchPlayerList } from '../../services/pprc';

const pending = { loading: true, list: [], error: '' };

export function usePlayerList() {
  const [state, setState] = useState(pending);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    fetchPlayerList({ fresh: attempt > 0 }).then(
      (list) => {
        if (current) setState({ loading: false, list, error: '' });
      },
      (error) => {
        if (current) setState({ loading: false, list: [], error: error.message });
      },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  function retry() {
    setState(pending);
    setAttempt((count) => count + 1);
  }
  return { ...state, retry };
}

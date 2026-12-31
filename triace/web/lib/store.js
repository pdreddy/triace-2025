// A tiny value that React components can follow.
import { useSyncExternalStore } from "react";

export function createStore(value, onFirstUse) {
  const listeners = new Set();
  let started = false;
  const store = {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      for (const notify of listeners) notify();
    },
    use: () => useSyncExternalStore(subscribe, store.get),
  };
  function subscribe(notify) {
    listeners.add(notify);
    if (!started) {
      started = true;
      onFirstUse?.();
    }
    return () => listeners.delete(notify);
  }
  return store;
}

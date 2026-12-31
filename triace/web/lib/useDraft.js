// State that survives a reload or an expired sign-in, until the tab closes.
import { useEffect, useState } from "react";

const prefix = "triace-draft:";
// Without a key it is ordinary state.
export function useDraft(key, initial) {
  const [value, set] = useState(() => {
    try {
      return (key && JSON.parse(sessionStorage.getItem(prefix + key))) || initial();
    } catch {
      return initial();
    }
  });
  useEffect(() => {
    if (!key) return;
    try {
      sessionStorage.setItem(prefix + key, JSON.stringify(value));
    } catch {} // Private browsing can block storage.
  }, [key, value]);
  const clear = () => {
    try {
      sessionStorage.removeItem(prefix + key);
    } catch {}
  };
  return [value, set, clear];
}

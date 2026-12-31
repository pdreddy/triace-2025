// Day (white) is the default. A visitor's own choice is kept on their device; index.html applies it before the first paint, so pages never flash.
import { useSyncExternalStore } from 'react';

const root = document.documentElement, listeners = new Set();
let theme = root.dataset.theme === 'dark' ? 'dark' : 'light';
function show(next) {
  theme = next; root.dataset.theme = next;
  const meta = document.querySelector('[name=theme-color]');   // the phone's status bar matches the header
  if (meta) meta.content = next === 'dark' ? '#0b1f36' : '#173f7a';
  listeners.forEach(fn => fn());
}
export const useTheme = () => useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); }, () => theme);
export function setTheme(next) {
  show(next);
  try { localStorage.setItem('triace-theme', next); } catch { /* private browsing can block storage */ }
}
addEventListener('storage', e => { if (e.key === 'triace-theme' && e.newValue) show(e.newValue); });   // another open tab changed it

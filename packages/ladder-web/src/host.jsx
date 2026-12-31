// What the ladder screens need from the app that mounts them. The app builds one `host` object and wraps the ladder
// routes in <LadderHostProvider host={host}>; the screens read it with useLadderHost(). Nothing else is imported from the app.
//
//   host.service      the data service: { loading, setupError, subscribeLadder(path, onValue, onError) -> unsubscribe,
//                     ladderAction(payload) -> Promise, ladderDemo? } (Supabase, or the local demo server)
//   host.user         the signed-in person: { uid, anonymous, admin } or null
//   host.practice     the local Group A practice description (the demo only), or undefined
//   host.PprcLookup   a React component to find a PPRC player: props { query, linked, onPick, onUnlink }
//   host.ladder2026   { results, decisions }: the Ladder 2026 results table (text) and the name decisions (object)
//
// Routes: the screens link to /ladder/*, /home, /player-login, /admin/login and /pprc/<id>, so the app must serve those paths.
// Styles: they use the ladder rules in the app stylesheet (class names starting l, e.g. .lcard, .lchip, .ladder-screen).
import { createContext, useContext } from 'react';

const Host = createContext(null);
export const LadderHostProvider = ({ host, children }) => <Host.Provider value={host}>{children}</Host.Provider>;
export function useLadderHost() {
  const host = useContext(Host);
  if (!host) throw new Error('The ladder screens need a <LadderHostProvider host={…}> around them (see packages/ladder-web/src/host.jsx).');
  return host;
}

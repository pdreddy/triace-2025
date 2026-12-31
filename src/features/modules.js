export const MODULES = [
  { id: 'triace', name: 'TRIACE 2.0', path: '/triace/', status: 'active', tagline: 'Teams, tiers, fixtures and results' },
  { id: 'ladder', name: 'Singles Ladder', path: '/ladder', status: 'active', tagline: 'Challenge, compete and climb' },
  { id: 'koc', name: 'KOC', path: '/koc/', status: 'active', tagline: 'Auctions, teams, scores and standings' },
  { id: 'po', name: 'PO', path: '/po', status: 'soon', tagline: 'Coming soon' }
];
// Which format a URL belongs to: 'home' for Player Home, a module id for its own paths, otherwise TRIACE (every
// existing TRIACE route keeps its address: /tiers, /league, /team/..., /admin, ...).
export function moduleForPath(path) {
  if (path === '/' || path === '/home' || path === '/player-login') return 'home';
  const found = MODULES.find(({ path: base }) => {
    const prefix = base.replace(/\/$/, '');
    return path === prefix || path.startsWith(prefix + '/');
  });
  return found?.id || 'triace';
}

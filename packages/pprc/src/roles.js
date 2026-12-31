// One account per person; what the person may do comes from roles. A role is written "player", "captain", "admin" or "organiser:<module>".
// Roles are stored in the account's app_metadata.roles (only the server can write it). Accounts made before roles existed still work:
// app_metadata.admin = true is an admin, and the sign-in address says captain (@captain.traice.local) or player (@player.traice.local).
export const CLUB_MODULES = ['triace', 'ladder', 'koc'];
const SIMPLE = ['player', 'captain', 'admin'];
export const isRole = value => typeof value === 'string' && (SIMPLE.includes(value) || (value.startsWith('organiser:') && CLUB_MODULES.includes(value.slice(10))));

// For a list typed or sent by a person: every entry must be a valid role. Returns it sorted, without repeats.
export function validRoles(list) {
  if (!Array.isArray(list)) throw new Error('Roles must be a list.');
  const bad = list.find(role => !isRole(role));
  if (bad !== undefined) throw new Error(`“${String(bad).slice(0, 40)}” is not a role. Use player, captain, admin or organiser:<module>.`);
  return [...new Set(list)].sort();
}

// The roles of a person, from a Supabase user (app_metadata) or from the browser's user object ({ admin, captain, player, roles, email }).
export function rolesOf(user) {
  const meta = user?.app_metadata ?? {}, email = String(user?.email || '').toLowerCase(), set = new Set();
  for (const role of [...(Array.isArray(meta.roles) ? meta.roles : []), ...(Array.isArray(user?.roles) ? user.roles : [])]) if (isRole(role)) set.add(role);
  if (meta.admin === true || user?.admin === true) set.add('admin');
  if (user?.captain === true || email.endsWith('@captain.traice.local')) set.add('captain');
  if (user?.player === true || email.endsWith('@player.traice.local')) set.add('player');
  return [...set].sort();
}

// May this person act in the module? An admin may everywhere; an organiser only in their module.
export const canOrganise = (roles, module) => roles.includes('admin') || roles.includes(`organiser:${module}`);

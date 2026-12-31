// Phase D of docs/SUPABASE_APP.md: move the Firebase sign-in accounts to Supabase Auth, keeping usernames (the made-up emails) and old uids.
//   firebase auth:export accounts.json --format=json --project <project id>        (run once, with your own Firebase login; contains password hashes: keep it private)
//   node scripts/postgres/accounts.mjs accounts.json                               plan only: counts, nothing is sent anywhere
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/postgres/accounts.mjs accounts.json --apply [--logins ~/new-logins.csv]
// Passwords cannot move (Firebase hashes them with scrypt, Supabase takes bcrypt), so every moved account gets a new random password, written to
// the --logins file (mode 600) and never printed. Captains get theirs again with "Reset login", administrators from the file or another administrator.
// Anonymous visitors are not moved: they have no username and no way to sign in again. Run again safely: accounts that exist are left alone.
import fs from 'node:fs';
import { randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isCaptainEmail } from '@traice/core/captainAccount.js';
import { isPlayerEmail } from '@ladder/core/playerAccount.js';

const LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const randomPassword = (pick = randomInt, length = 20) => Array.from({ length }, () => LETTERS[pick(LETTERS.length)]).join('');

const adminClaim = user => { try { return JSON.parse(user.customAttributes || '{}').admin === true; } catch { return false; } };
export function planAccounts(exported, pick = randomInt) {
  const plan = { create: [], skipped: { anonymous: 0, noEmail: 0 }, counts: { admin: 0, captain: 0, player: 0, other: 0 } };
  for (const user of exported?.users ?? []) {
    const email = String(user.email || '').trim().toLowerCase();
    if (!email) { (user.providerUserInfo?.length ? plan.skipped.noEmail++ : plan.skipped.anonymous++); continue; }
    const admin = adminClaim(user), role = admin ? 'admin' : isCaptainEmail(email) ? 'captain' : isPlayerEmail(email) ? 'player' : 'other';
    plan.counts[role]++;
    plan.create.push({
      role, password: randomPassword(pick),
      body: { email, email_confirm: true, app_metadata: { legacy_uid: user.localId, ...(admin ? { admin: true } : {}) }, user_metadata: user.displayName ? { displayName: user.displayName } : {}, ...(user.disabled ? { ban_duration: '876000h' } : {}) }
    });
  }
  return plan;
}

// POST /auth/v1/admin/users once per account. 422 with email_exists means it was moved before: left alone (idempotent).
export async function applyAccounts(plan, { url, serviceKey, fetchImpl = (...args) => fetch(...args) }) {
  const result = { created: [], existing: [], failed: [] };
  for (const item of plan.create) {
    const response = await fetchImpl(`${url.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...item.body, password: item.password }) });
    if (response.ok) result.created.push(item);
    else if (response.status === 422 && /exist|registered/i.test(await response.text().catch(() => ''))) result.existing.push(item.body.email);
    else result.failed.push({ email: item.body.email, status: response.status });
  }
  return result;
}
export const loginsCsv = created => ['email,password,role', ...created.map(item => `${item.body.email},${item.password},${item.role}`)].join('\n') + '\n';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), loginsAt = args.indexOf('--logins');
  const file = args.find((arg, i) => !arg.startsWith('--') && i !== loginsAt + 1 || (loginsAt < 0 && !arg.startsWith('--')));
  if (!file) { console.error('Give the Firebase auth export file (see the top of this script).'); process.exit(2); }
  const plan = planAccounts(JSON.parse(fs.readFileSync(file, 'utf8')));
  console.log(`To move: ${plan.create.length} (${Object.entries(plan.counts).map(([k, v]) => `${v} ${k}`).join(', ')}). Not moved: ${plan.skipped.anonymous} anonymous visitors${plan.skipped.noEmail ? `, ${plan.skipped.noEmail} without an email` : ''}.`);
  if (!args.includes('--apply')) { console.log('Plan only. Add --apply (with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set) to create them.'); process.exit(0); }
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if (!url || !serviceKey) { console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your terminal first (the key is a secret: do not paste it anywhere).'); process.exit(2); }
  const logins = loginsAt >= 0 && args[loginsAt + 1] && !args[loginsAt + 1].startsWith('--') ? args[loginsAt + 1] : `${process.env.HOME}/pprc-new-logins.csv`;
  const result = await applyAccounts(plan, { url, serviceKey });
  if (result.created.length) fs.writeFileSync(logins, loginsCsv(result.created), { mode: 0o600 });
  console.log(`Created ${result.created.length}${result.created.length ? ` (new passwords in ${logins}, readable by you only)` : ''}; already there ${result.existing.length}; failed ${result.failed.length}${result.failed.length ? `: ${JSON.stringify(result.failed.slice(0, 5))}` : ''}.`);
  process.exitCode = result.failed.length ? 1 : 0;
}

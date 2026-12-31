// Turns a raw error into "what to fix", for the technical-details panel on the live site and the /status page.
export function diagnose(message = '') {
  const text = String(message);
  if (/Supabase setup is missing/i.test(text)) return 'The Supabase web settings are missing in this build. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (.env.local on your computer, Netlify → Site configuration → Environment variables for the live site), then rebuild.';
  if (/anonymous sign-ins? are disabled|anonymous_provider_disabled/i.test(text)) return 'Anonymous sign-in is switched off. Supabase → Authentication → Sign In / Providers → turn on “Allow anonymous sign-ins”.';
  if (/not readable|permission|(?:could not load data|request failed) \((?:401|403)\)|42501|PGRST202|function .* does not exist/i.test(text)) return 'Supabase refused the read, or the database functions are missing. Run bash migrate-postgres.sh against this project to install them, and check the anon key is the public (anon) one.';
  if (/could not finish|\((?:404|5\d\d)\)|Edge Function|bootstrapTournament|internal/i.test(text)) return 'The Edge Function does not answer. It is probably not deployed to this project: run bash ship.sh (it builds and deploys it), and check that the secrets are set (docs/SUPABASE_APP.md).';
  if (/network|offline|failed to fetch|could not reach|ERR_|timeout/i.test(text)) return 'The browser could not reach Supabase. Check the connection, a blocker or firewall, and that VITE_SUPABASE_URL in the build is correct.';
  return 'Open the browser console (F12 → Console) for the full error.';
}

export const STATUS_ICON = { ok: '✓', fail: '✗', warn: '!', running: '…' };

#!/usr/bin/env bash
# One command to go live (or redeploy):  bash ship.sh
#   (default)        install, test, build, then build and deploy the Supabase Edge Function ("api")
#   --dry-run        run every check and the build, show the plan; deploy nothing
#   --skip-install   do not run npm ci first
#   --browser-tests  also run the browser tests before deploying (slower)
# Needs Node 24.12+ (below 25), and the Supabase CLI logged in once:  npx supabase login
# The project is taken from SUPABASE_PROJECT_REF, or from VITE_SUPABASE_URL in .env.local (https://<ref>.supabase.co).
# Commit your changes first: a deploy must match a commit. The site itself is built by Netlify from git (push the branch Netlify builds).
# One-time setup (secrets, the hourly schedule): docs/SUPABASE_APP.md.
set -uo pipefail
cd "$(dirname "$0")"
DRY=0; INSTALL=1; BROWSER=0
for a in "$@"; do case "$a" in
  --dry-run) DRY=1 ;; --skip-install) INSTALL=0 ;; --browser-tests) BROWSER=1 ;;
  *) echo "Unknown option: $a"; exit 1 ;; esac; done
step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }
fail() { printf '\033[31m%s\033[0m\n' "$1"; exit 1; }

. scripts/ensure-node.sh || exit 1   # fixes Node by itself (nvm or Homebrew) when it is too old

REF=${SUPABASE_PROJECT_REF:-$(sed -nE 's#^VITE_SUPABASE_URL=https?://([a-z0-9]+)\.supabase\.co.*#\1#p' .env.local 2>/dev/null | head -1)}
[ -n "$REF" ] || fail "Could not tell which Supabase project to deploy to. Set VITE_SUPABASE_URL in .env.local (https://<ref>.supabase.co) or export SUPABASE_PROJECT_REF."

if [ "$INSTALL" = 1 ]; then step "1. Install dependencies"; npm ci || fail "Install failed."; fi
step "2. Tests"; npm test || fail "Unit tests failed. Nothing was deployed."
step "3. Build the site"; npm run build || fail "The build failed. Nothing was deployed."
if [ "$BROWSER" = 1 ]; then step "4. Browser tests"; npm run test:browser || fail "Browser tests failed. Nothing was deployed."; fi
step "5. Build the Edge Function"; node scripts/build-edge.mjs || fail "The Edge Function build failed."

if [ "$DRY" = 1 ]; then echo; echo "Dry run: everything above passed. It would now deploy the Edge Function 'api' to project $REF. Nothing was deployed."; exit 0; fi
[ -z "$(git status --porcelain)" ] || fail "There are uncommitted changes. Commit them first: a deploy must match a commit."
step "6. Deploy the Edge Function to $REF"
npx supabase functions deploy api --project-ref "$REF" --no-verify-jwt --use-api || fail "The deploy failed. If it says you are not logged in: npx supabase login"
echo; echo "Deployed. The site itself is built by Netlify from git: push the branch Netlify builds."

#!/usr/bin/env bash
# One command to copy the Firebase data into Postgres (Supabase, Neon, or any Postgres), season by season.
#   bash migrate-postgres.sh --dry-run                     export, load into a throw-away in-memory Postgres, show the counts. Writes nothing.
#   DATABASE_URL='postgresql://...' bash migrate-postgres.sh      replace the tables in that database
# Read-only on Firebase. The shared project's PPRC data (pprcMaster, pprcClubs) needs no key. KOC's own database (po-bid) is
# added when a po-bid-firebase-adminsdk-*.json key is in Desktop or Downloads; without it, that part is skipped.
set -uo pipefail
cd "$(dirname "$0")"
OUT=.local-migration
fail() { printf '\033[31m%s\033[0m\n' "$1"; exit 1; }
. scripts/ensure-node.sh || exit 1
[ "${1:-}" = "--dry-run" ] || [ -n "${DATABASE_URL:-}" ] || fail "Set DATABASE_URL to your Postgres connection string, or run with --dry-run."
[ -d node_modules/pg ] || npm install >/dev/null || fail "npm install failed."

# One key file per Firebase project, found by name in Desktop or Downloads (or one folder inside them) (never read by Claude). Without one, that project is skipped
# (multiclub still gives the PPRC data; its live TRIACE and ladder data need the key).
key_for() { ls -t "$HOME"/Desktop/"$1"-firebase-adminsdk-*.json "$HOME"/Desktop/*/"$1"-firebase-adminsdk-*.json "$HOME"/Downloads/"$1"-firebase-adminsdk-*.json "$HOME"/Downloads/*/"$1"-firebase-adminsdk-*.json 2>/dev/null | head -1; }
export_one() {   # <name> <project id> <what it holds>
  local KEY; KEY=$(key_for "$2"); echo; echo "== Export $2: $3"
  if [ -n "$KEY" ]; then GOOGLE_APPLICATION_CREDENTIALS="$KEY" node scripts/postgres/export.mjs "$1" "$OUT" || fail "The $2 export failed."
  elif [ "$1" = multiclub ]; then echo "No key file: taking only the public PPRC data."; node scripts/postgres/export.mjs multiclub "$OUT" || fail "The export failed."
  else rm -f "$OUT/pg-$1.json"; echo "Skipped: no $2-firebase-adminsdk-*.json in Desktop or Downloads, or a folder inside them. (Firebase console, $2, Project settings, Service accounts, Generate new private key.)"; fi
}
export_one multiclub multiclub-890ea "PPRC data, live TRIACE and ladder data"
export_one pobid po-bid "KOC 3"
export_one koc2 koc2-20fb8 "KOC 2 (old)"

echo; echo "== Load into Postgres"
if [ "${1:-}" = "--dry-run" ]; then node scripts/postgres/migrate.mjs "$OUT" --dry-run; else node scripts/postgres/migrate.mjs "$OUT" --database-url "$DATABASE_URL"; fi

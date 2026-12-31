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

echo "== 1/3 Export the PPRC data (multiclub-890ea)"
node scripts/postgres/export.mjs multiclub "$OUT" || fail "The export failed."

echo; echo "== 2/3 Export KOC's database (po-bid)"
KEY=$(ls -t "$HOME"/Desktop/po-bid-firebase-adminsdk-*.json "$HOME"/Downloads/po-bid-firebase-adminsdk-*.json 2>/dev/null | head -1)
if [ -n "$KEY" ]; then GOOGLE_APPLICATION_CREDENTIALS="$KEY" node scripts/postgres/export.mjs pobid "$OUT" || fail "The po-bid export failed."
else rm -f "$OUT/pg-pobid.json"; echo "Skipped: no po-bid-firebase-adminsdk-*.json key in Desktop or Downloads. (Firebase console, po-bid, Project settings, Service accounts, Generate new private key.)"; fi

echo; echo "== 3/3 Load into Postgres"
if [ "${1:-}" = "--dry-run" ]; then node scripts/postgres/migrate.mjs "$OUT" --dry-run; else node scripts/postgres/migrate.mjs "$OUT" --database-url "$DATABASE_URL"; fi

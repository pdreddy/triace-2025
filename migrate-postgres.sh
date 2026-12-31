#!/usr/bin/env bash
# One command to copy the Firebase data into Postgres (Supabase, Neon, or any Postgres), season by season.
#   bash migrate-postgres.sh --dry-run     export, load into a throw-away in-memory Postgres, show the counts. Writes nothing.
#   bash migrate-postgres.sh               replace the tables in your database (asks for the connection string once, then remembers it)
#   bash migrate-postgres.sh --refresh     first rebuild the PPRC data in Firebase (refresh-pprc.sh), then migrate: the whole thing in one go
# Read-only on Firebase. The shared project's PPRC data (pprcMaster, pprcClubs) needs no key. KOC's own database (po-bid) is
# added when a po-bid-firebase-adminsdk-*.json key is in Desktop or Downloads; without it, that part is skipped.
set -uo pipefail
cd "$(dirname "$0")"
OUT=.local-migration
fail() { printf '\033[31m%s\033[0m\n' "$1"; exit 1; }
DRY=0; REFRESH=0
for a in "$@"; do case "$a" in --dry-run) DRY=1 ;; --refresh) REFRESH=1 ;; *) fail "Unknown option $a. Use --dry-run and/or --refresh." ;; esac; done
. scripts/ensure-node.sh || exit 1

# The connection string is a secret: it is asked for once, hidden, and kept in ~/.pprc-database-url (owner-only, outside the repo).
URL_FILE="$HOME/.pprc-database-url"
if [ "$DRY" = 0 ] && [ -z "${DATABASE_URL:-}" ]; then
  if [ -f "$URL_FILE" ]; then DATABASE_URL=$(cat "$URL_FILE"); echo "Using the saved connection string ($URL_FILE)."
  else
    printf "Paste your Supabase connection string (Session pooler URI, with the password filled in). It is hidden and saved only on this computer.\n> "
    read -rs DATABASE_URL; echo
    case "$DATABASE_URL" in postgres://*|postgresql://*) ;; *) fail "That is not a postgresql:// connection string." ;; esac
    (umask 077; printf '%s' "$DATABASE_URL" > "$URL_FILE"); echo "Saved to $URL_FILE (delete it any time)."
  fi
fi
[ -d node_modules/pg ] || npm install >/dev/null || fail "npm install failed."

# Catch the usual connection-string mistakes before connecting.
if [ "$DRY" = 0 ]; then
  DATABASE_URL=$(printf '%s' "$DATABASE_URL" | tr -d '[:space:]' | sed -E "s/^['\"]//; s/['\"]$//")
  DB_USER=$(printf '%s' "$DATABASE_URL" | sed -E 's#^[a-z]+://([^:@/]+).*#\1#'); DB_HOST=$(printf '%s' "$DATABASE_URL" | sed -E 's#.*@([^:/?]+).*#\1#')
  bad() { printf '\033[31m%s\033[0m\n' "$1"; echo "Fix it: rm $URL_FILE   then run this again and paste the corrected string."; exit 1; }
  case "$DATABASE_URL" in *'['*|*']'*) bad "The connection string still has square brackets: [YOUR-PASSWORD] must be replaced by the real password, without brackets." ;; esac
  case "$DB_HOST" in *pooler.supabase.com) case "$DB_USER" in postgres.*) ;; *) bad "On the Supabase pooler the user must be postgres.<project-ref> (yours is \"$DB_USER\"). Copy the Session pooler URI from Connect in the Supabase dashboard." ;; esac ;; esac
fi

# Console exports (koc2-20fb8-default-rtdb-export.json and friends) are the easiest source: no key files, nothing written to Firebase.
EXPORTS=$(dirname "$(ls -t "$HOME"/Desktop/koc2-20fb8-default-rtdb-export.json "$HOME"/Desktop/*/koc2-20fb8-default-rtdb-export.json "$HOME"/Downloads/koc2-20fb8-default-rtdb-export.json "$HOME"/Downloads/*/koc2-20fb8-default-rtdb-export.json 2>/dev/null | head -1)" 2>/dev/null)
[ -f "$EXPORTS/koc2-20fb8-default-rtdb-export.json" ] || EXPORTS=""

if [ -n "$EXPORTS" ]; then
  echo "== Using the Firebase exports in $EXPORTS (no key files; Firebase is not changed)"
  [ "$REFRESH" = 1 ] && echo "(--refresh is not needed here: the PPRC data is rebuilt from the export every run.)"
  node scripts/postgres/from-exports.mjs "$EXPORTS" "$OUT" || fail "Could not prepare the data from the exports."
elif [ "$REFRESH" = 1 ]; then
  echo "== Refresh the PPRC data in Firebase first (rebuilds pprcMaster and pprcClubs; refresh-pprc.sh saves a backup)"
  CHECK=$(bash refresh-pprc.sh --dry-run 2>&1) || { echo "$CHECK" | tail -15; fail "The refresh would fail (see above). Nothing was changed."; }
  [ "$DRY" = 1 ] && echo "Dry run: skipping the live Firebase write." || { bash refresh-pprc.sh || fail "The refresh failed."; }
  echo
fi

if [ -z "$EXPORTS" ]; then
# One key file per Firebase project, found by name in Desktop or Downloads (or one folder inside them) (never read by Claude). Without one, that project is skipped
# (multiclub still gives the PPRC data; its live TRIACE and ladder data need the key).
key_for() { ls -t "$HOME"/Desktop/"$1"-firebase-adminsdk-*.json "$HOME"/Desktop/*/"$1"-firebase-adminsdk-*.json "$HOME"/Downloads/"$1"-firebase-adminsdk-*.json "$HOME"/Downloads/*/"$1"-firebase-adminsdk-*.json 2>/dev/null | head -1; }
export_one() {   # <name> <project id> <what it holds>
  local KEY; KEY=$(key_for "$2"); [ "$1" = multiclub ] && [ -f "${PPRC_KEY:-}" ] && KEY=$PPRC_KEY; echo; echo "== Export $2: $3"
  if [ -n "$KEY" ]; then GOOGLE_APPLICATION_CREDENTIALS="$KEY" node scripts/postgres/export.mjs "$1" "$OUT" || fail "The $2 export failed."
  elif [ "$1" = multiclub ]; then echo "No key file: taking only the public PPRC data."; node scripts/postgres/export.mjs multiclub "$OUT" || fail "The export failed."
  else rm -f "$OUT/pg-$1.json"; echo "Skipped: no $2-firebase-adminsdk-*.json in Desktop or Downloads, or a folder inside them. (Firebase console, $2, Project settings, Service accounts, Generate new private key.)"; fi
}
export_one multiclub multiclub-890ea "PPRC data, live TRIACE and ladder data"
export_one pobid po-bid "KOC 3"
export_one koc2 koc2-20fb8 "KOC 2 (old)"
fi

echo; echo "== Load into Postgres"
if [ "$DRY" = 1 ]; then node scripts/postgres/migrate.mjs "$OUT" --dry-run; else node scripts/postgres/migrate.mjs "$OUT" --database-url "$DATABASE_URL"; fi

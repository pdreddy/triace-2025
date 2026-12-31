#!/usr/bin/env bash
# One command to rebuild the PPRC data and load it into the shared database.
#   bash refresh-pprc.sh                 finds the KOC export and the multiclub key file by itself
#   bash refresh-pprc.sh <export.json>   use this export file
#   bash refresh-pprc.sh --dry-run       build and show the plan, write nothing
#   PPRC_KEY=/path/to/key.json bash refresh-pprc.sh   use this multiclub-890ea key file, wherever it is
# Only pprcMaster (ratings, players, history) and pprcClubs (the stored matches the admin UTR upload re-rates from) of multiclub-890ea are replaced; a backup is saved first. KOC's live data (clubs/koc) is never touched.
set -uo pipefail
cd "$(dirname "$0")"
DB="https://multiclub-890ea-default-rtdb.firebaseio.com"
DRY=0; EXPORT=""
for a in "$@"; do case "$a" in --dry-run) DRY=1 ;; *) EXPORT="$a" ;; esac; done
fail() { printf '\033[31m%s\033[0m\n' "$1"; exit 1; }

. scripts/ensure-node.sh || exit 1   # fixes Node by itself (nvm or Homebrew) when it is too old

KEY=${PPRC_KEY:-}; [ -f "$KEY" ] || KEY=$(ls -t "$HOME"/Desktop/multiclub-890ea-firebase-adminsdk-*.json "$HOME"/Desktop/*/multiclub-890ea-firebase-adminsdk-*.json "$HOME"/Downloads/multiclub-890ea-firebase-adminsdk-*.json "$HOME"/Downloads/*/multiclub-890ea-firebase-adminsdk-*.json 2>/dev/null | head -1)
[ -n "$KEY" ] || fail "Could not find multiclub-890ea-firebase-adminsdk-*.json in Desktop or Downloads (or a folder inside them)."

if [ -z "$EXPORT" ]; then
  EXPORT=$(ls -t "$HOME"/Desktop/koc2*rtdb*.json "$HOME"/Desktop/*/koc2*rtdb*.json "$HOME"/Downloads/koc2*rtdb*.json "$HOME"/Downloads/*/koc2*rtdb*.json 2>/dev/null | head -1)   # the KOC export, not another project's
  [ -n "$EXPORT" ] || EXPORT=$(ls -t "$HOME"/Downloads/*rtdb*export*.json "$HOME"/Desktop/*rtdb*export*.json "$HOME"/Downloads/*rtdb*.json "$HOME"/Desktop/*rtdb*.json "$HOME"/Desktop/*/*rtdb*.json "$HOME"/Downloads/*/*rtdb*.json 2>/dev/null | grep -v adminsdk | head -1)
fi
[ -n "$EXPORT" ] && [ -f "$EXPORT" ] || fail "Could not find the KOC export. Run: bash refresh-pprc.sh /full/path/to/the-export.json"

# KOC 3 is live in the po-bid export; the koc2 export can hold far fewer matches. Build from the fuller one so the refresh never drops KOC matches.
POBID="$(dirname "$EXPORT")/po-bid-default-rtdb-export.json"
if [ -f "$POBID" ]; then
  mkdir -p .local-migration
  node scripts/postgres/build-input.mjs "$EXPORT" "$POBID" .local-migration/pprc-build-input.json || fail "Could not combine the exports."
  EXPORT=.local-migration/pprc-build-input.json
fi

echo "Key file:    $KEY"
echo "KOC export:  $EXPORT"
echo "Database:    $DB (pprcMaster only)"
echo

echo "== 1/2 Rebuild the PPRC data"
node scripts/migrate-pprc.mjs "$EXPORT" .local-migration scripts/migration/name-decisions.json || fail "The migration failed (see above). Nothing was written."

echo; echo "== 2/2 Load it into the database"
if [ "$DRY" = 1 ]; then
  GOOGLE_APPLICATION_CREDENTIALS="$KEY" node scripts/import-pprc.mjs .local-migration/multiclub.json --database-url "$DB" --only pprcMaster,pprcClubs
  echo; echo "Dry run only: nothing was written. Run without --dry-run to load it."
else
  GOOGLE_APPLICATION_CREDENTIALS="$KEY" node scripts/import-pprc.mjs .local-migration/multiclub.json --database-url "$DB" --only pprcMaster,pprcClubs --replace --write || fail "The import failed (see above)."
  echo; echo "Done. Open /pprc on the live site to check the players, ratings and badges."
fi

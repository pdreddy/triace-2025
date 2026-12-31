# Moving KOC onto Supabase

Accounts: `node scripts/postgres/accounts.mjs accounts.json --koc-users koc-users.json` plans (and with `--apply` creates) KOC accounts from Firebase's auth export plus KOC's `masterPprcUsers`: real e-mails kept, role `player`, KOC admins `organiser:koc` (never club admin), team captains `captain` with `koc_team_id`, and `kocWrite` now lets a captain write only their own team's lineups. People sign in by e-mail and use "Forgot password". Wallets, XP and the Cloud Functions are not moved yet.

Wallets and functions: `@pprc/core/kocEconomy.js` ports `placeBet`, `settlePredictionsOnResult` and `revealLineupsOnLock` as pure functions; the server calls are `kocPlaceBet`, `kocWallet` (your own coins, XP, bets) and `kocWrite`, which now also settles bets when a match result is written and checks/reveals lineups when a lineup changes. Coins live in the `koc/economy` document, loaded from KOC's `masterPprcUsers`, `walletTransactions` and `predictions` by `migrate-postgres.sh`. Not ported: `adminUnclaimPlayer`, `adminUpdateContact` (they used a shared admin password, to be replaced by roles), `reserveAccountIdentity` and `changeMyEmail` (Supabase Auth keeps e-mails unique itself).

Screens: `koc/src/supabaseCompat/` answers every `firebase/*` import of the KOC screens (app, app-check, auth, database, functions) with Supabase versions, switched on by building with `VITE_KOC_BACKEND=supabase` (plus the usual `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`); without it KOC is built exactly as before. The sign-in session is shared with the rest of the app. A test checks that every name the screens import exists in the stand-ins. Account and player data now work through the checked `kocRead` / `kocWrite` calls (`kocAccess.js`): you read and write your own `masterPprcUsers/<uid>` record and the `players` you own, never `role`, `coins`, `xp`, `level` or `rating`; any signed-in visitor reads players and the search index; claims and the search index are writable by real accounts; `playerAliases`, `ratingsMaster`, `playerAdmin` by organisers only; `accountIndex` is gone (Supabase keeps e-mails unique). NOT yet working in that build: the admin unclaim/contact actions, changing your e-mail, and the `walletTransactions` / `predictions` paths (use `kocWallet` / `kocPlaceBet`; the screens that read them directly still need changing); and it has never been opened in a browser against a real Supabase. Try it with a preview first; do not switch the live /koc/ until the account and player data are moved.

Status: **read and write sides built, plus a Firebase-style database layer (`koc/src/supabaseDb.js`: ref, get, onValue, set, update, remove, push, runTransaction, query); the screens are NOT switched to it and accounts are not moved.** The layer is tested but deliberately not wired in: the screens also use Firebase sign-in, `masterPprcUsers`, wallets, claims and Cloud Functions (`koc/functions`, placeBet and others), which the layer refuses ("not on Supabase yet"). Switching the season screens means first moving those accounts and functions; wiring the layer earlier would break sign-in. Writes: the `kocWrite` call (`supabase/functions/_shared/kocAccess.js`) takes up to 50 `{path, value}` changes to `koc_s3`, applied together by `write_koc`; a null removes. Admins and `organiser:koc` may write anywhere in the season; captains only lineup submissions (not yet limited to their own team until accounts are moved); visitors and the old seasons never. Firebase's multi-path `update`, `push`, `serverTimestamp` and transactions are not emulated yet: the screen layer must do those itself. The database function `read_koc(path)` and the browser helper `createKocReads` (`src/services/supabaseReads.js`) read KOC season data (`koc_s3`, `KOC2DB`, `KOC2DBPONEW`) from the copy in `raw.firebase_nodes` that the earlier migration loaded (sources `po-bid` and `koc2-20fb8`), for signed-in visitors only; accounts, wallets and predictions are refused. It is only as fresh as that last copy. The write side (lineups, scores, admin edits), the account move and the KOC screens still need the work below, and a fresh export for anything changed since the last copy.

Old status: The move needs a copy of the KOC data that only you can make, and the KOC screens (about 20,000 lines under `koc/`) read Firebase directly, so nothing can be ported or tested without it. Rule for all of it: the live `clubs/koc` data is never read, written or exposed by this repo; work only from the export you make.

## What KOC stores today (from `koc/src/firebasePaths.jsx` and `koc/database.rules.json`)

- **Season `koc_s3`:** teams, matches, playerRatings, admin, adminUsers, schedule, settings, standings, pprcRatings, playerHistory, teamHistory, playerMatchups, teamMatchups, playerEligibility, cachedSummaries, auditLogs, lineupSubmissions, lineupSubmissionMeta, revealedLineups, lineupUnlocks, lineupDeletes.
- **Older seasons:** `KOC2DB`, `KOC2DBPONEW`.
- **Accounts and wallet, outside any season:** masterPprcUsers (coins, xp, badges, email), players, playerClaims, claimedRosters, accountIndex/email, playerSearchIndex, walletTransactions, predictions.

## Plan (each step ends with tests green)

1. **You export** the data to a file on your own computer (below). Do not paste it into chat.
2. **Raw copy:** an import script writes each top-level path as one JSON document in `app_state` (key `koc/<path>`), the same way TRIACE and the ladder are stored. Nothing is reshaped, so the numbers can be compared one for one (as `compare-reads.mjs` does for the earlier move).
3. **Accounts:** KOC users become normal accounts with roles (`captain`, `organiser:koc`) through `scripts/postgres/accounts.mjs`; wallet and XP stay with the person.
4. **Screens:** replace `koc/src/firebase.jsx` with a small data layer over the Edge Function, then mount KOC pages inside the club shell. Only after that does Firebase leave the repo (`koc/legacy`, `koc/functions`, the root `firebase` dependency).
5. **Typed tables** only where a query needs them (standings, matches), later.

## The export (you run this, on your computer)

Firebase console, Realtime Database, the `multiclub-890ea` project: open the data tab, pick **only the KOC branch you want copied**, and use *Export JSON* from its menu. Save it as `koc-export.json` outside the repository. Then tell me it exists and its size; I will write the import against its shape without ever seeing the live database.

## Open questions

- Are the old seasons (`KOC2DB`, `KOC2DBPONEW`) needed, or only `koc_s3`?
- Do predictions and the wallet (coins, XP) carry over?

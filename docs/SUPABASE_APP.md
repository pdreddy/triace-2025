# Moving the app to Supabase (branch `codex/supabase-app`)

Decisions: backend logic runs as **Supabase Edge Functions**; people sign in with **Supabase Auth using their current usernames**; Firebase stays the source of truth until the cutover phase, so every phase can be undone.

## Design in one paragraph
Every Cloud Function writes through one helper, `mutate(operation, path)`: read a tree, apply a pure operation from `@traice/core` or `@ladder/core`, commit in one transaction. In Postgres that tree is one JSON document (`app_state`: `traice2_0` and `traice2_0/ladder`), and `@pprc/state`'s `mutateState` does the same read, apply, compare-and-swap, retry. The rules packages are not rewritten; the Edge Functions are thin wrappers (check who is calling, call `mutateState`, return the result). History stays in the typed tables from `docs/POSTGRES.md`. Visitors read documents through `public_state(key)`, an allowlist copied from `database.rules.json`.

## Phases
| # | Phase | Check before the next |
| --- | --- | --- |
| A | **Foundation (this branch, done):** `app_state`, `get_state`, `put_state`, `public_state`, `@pprc/state`, migration of the live tree (never overwrites live documents unless `--replace-state`) | 8 tests on real Postgres: races retry, failures write nothing, private nodes never read |
| B | **Read path:** a Supabase data service for the app's reads (public state, rankings, season history) behind a flag, side by side with Firebase | same numbers on both sources for every screen |
| C | **Edge Functions, group by group** (below), each tested against a copy of the state before it is switched on | every function: same input, same new state as the Cloud Function |
| D | **Sign-in:** Supabase Auth for captains, players, organizers; one-time move of existing accounts; admin rights in a table | each role signs in and sees only its own data (RLS tests) |
| E | **Live updates and the data layer:** `src/services` on Supabase with Realtime, flag per screen group | a full tournament round on a staging project |
| F | **Cutover:** Firebase read-only, then retired | rollback = flip the flag (Firebase was not written to in B to E) |

## The 38 Cloud Functions, in Edge Function groups (phase C)
| Group | Functions | Notes |
| --- | --- | --- |
| Setup | healthCheck, bootstrapTournament, importSeason1, saveConfiguration, manageSeason | one-off or admin |
| Registration and teams | registerTeam, updateTeam, withdrawTeam, resetCaptainLogin, linkPprc | owner checks move to RLS and the function |
| League | recalculateTiers, groupRosterDrafts, generateFixtures, generatePlayoffs, setSchedule, moveFixture, autoSchedule, addBufferWeeks, saveCalendar, saveEarlyBird, saveLeagueRules | admin only |
| Results | submitResult, reviewResult, issueChallenge | captains and admin |
| Partner board | createPartnerPost, expressInterest, closePartnerPost, markPartnerPicked, reopenPartnerPost | owner checks |
| Ladder | ladderAction, ladderSweep (scheduled) | its own document; reads PPRC ratings from the typed tables |
| Admin accounts | listAdmins, createAdmin, resetAdminPassword, removeAdmin | moves with phase D |
| PPRC data | syncPprcUtr | re-rates from the typed tables, writes ratings |
| Backups | scheduledBackup, backupNow | Postgres backups plus a JSON dump of `app_state` |

## Not testable from the development sandbox
It cannot reach supabase.co. Everything is tested on real Postgres in memory (PGlite); the Edge Function wrappers, Supabase Auth and Realtime need a run against a Supabase project of yours (a staging project is recommended before production).

## Phase B: the read path (built)
- **SQL:** `public_state(key)` (tournament and ladder documents, allowlist) and `read_public(path)` (PPRC nodes in Firebase's exact shape; only `pprcMaster` and `pprcClubs`).
- **App:** `src/services/supabaseReads.js`. With `VITE_DATA_SOURCE=supabase` (plus `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) the player data and the tournament and ladder reads come from Supabase, polled every 15 seconds. Sign-in and every write stay on Firebase, so the app then shows the last migration, not live edits. **For comparing the two sources only; do not run a tournament on it.**
- **Check:** `node scripts/postgres/compare-reads.mjs --supabase-url https://<ref>.supabase.co --anon-key <anon key>` compares Firebase and Supabase for the player list, a sample of profiles, club meta and every public tournament node. Differences are expected only where Firebase changed since the last migration or fixes are not yet refreshed in Firebase.

## Phase C, part 1: the 22 "one operation" callables (built, in `supabase/functions/_shared/`)
`callables.js` is a table: for each callable, who may call it (`user` or `admin`), which operation from `@traice/core` it applies and which arguments it takes. `runCallable` checks the caller, runs the operation through `mutateState` (with the same roster-name sync `mutate` does) and maps failures to the same codes the Firebase functions throw. `http.js` wraps it in the `{result}` / `{error}` envelope. **`tests/unit/callables.test.js` reads `functions/index.js` and fails if any of the 22 differs in caller rule, operation or argument order.**

Done: saveConfiguration, recalculateTiers, generateFixtures, submitResult, reviewResult, generatePlayoffs, createPartnerPost, expressInterest, closePartnerPost, markPartnerPicked, reopenPartnerPost, saveEarlyBird, saveCalendar, autoSchedule, addBufferWeeks, saveLeagueRules, manageSeason, setSchedule, moveFixture, issueChallenge, updateTeam, linkPprc.

Not yet (each has more than one step, or touches accounts or other data): healthCheck, bootstrapTournament, importSeason1, registerTeam, groupRosterDrafts, syncPprcUtr, withdrawTeam, resetCaptainLogin, the four admin-account functions, both backups, ladderAction, ladderSweep.

Known difference: Firebase hands an empty tree to an operation as `null`, this hands `{}`. This is not yet tested for each operation: the tests start from a set-up tournament. Before cutover, run every callable against an empty document on both backends.
Nothing here deploys anything: sign-in (phase D) supplies `authenticate`, and the Edge Function entry file is written then.

## Phase D: sign-in and private data (server side built)
- **Who is calling** (`supabase/functions/_shared/auth.js`): the Edge Function asks Supabase Auth about the token on every request, so removing an administrator or banning an account works at once. Only `app_metadata` is trusted (`admin`, and `legacy_uid`, the old Firebase uid such as `cap_<teamId>`, so ownership already recorded in the tournament state keeps matching). `user_metadata` can be edited by the person and is ignored. Admin rights therefore live in the database (`auth.users`), not in a token. A visitor's anonymous sign-in counts as signed in, as it did in Firebase.
- **Private reads** (`privateReads.js`): `database.rules.json` ported rule by rule, tested for every private path against owner, someone else, administrator and signed-out: registrations (owner, co-owner, admin), teamsByOwner, partnerPrivate, partnerByOwner, ladder accounts, requests and notifications. Everything else non-public is administrator-only.
- **Moving the accounts** (`scripts/postgres/accounts.mjs`): `firebase auth:export` once, plan, then `--apply` with the service-role key in your own terminal (never pasted anywhere). Usernames and uids are kept. **Passwords cannot move** (Firebase scrypt vs Supabase bcrypt): each account gets a new random password, written to a private file; captains get theirs again with Reset login. Anonymous visitors are not moved.
- **Still to do for this phase:** the Edge Function entry file that joins `supabaseAuthenticator`, `handle` and `readPrivate`; the account functions (create, reset and remove admin, captain login create and reset) on the Supabase Auth admin API; the browser sign-in screens. These need a Supabase project to try against, so they come with a staging run.

## Phase C and D, completed on the server side
**Every Cloud Function except `syncPprcUtr` now has a Supabase version**, in `supabase/functions/_shared/` (`callables.js` simple table, `handlers.js` the rest, `dispatch.js` the single entry, `http.js` the envelope and CORS, `authAdmin.js` accounts, `auth.js` who is calling, `privateReads.js` owner-scoped reads). `supabase/functions-src/api.js` is the one Edge Function ("api"); `node scripts/build-edge.mjs` bundles it into `supabase/functions/api/index.js` (not committed). The browser calls `POST <project>/functions/v1/api/<name>` with `{"data": ...}`; private reads are the `readPrivate` callable.

| Firebase | Supabase |
| --- | --- |
| Admin claim on the account | `app_metadata.admin`, read live on every request |
| Anonymous visitors | Supabase anonymous sign-in (switch it on under Authentication → Sign In / Providers) |
| Captain uid `cap_<teamId>` | `app_metadata.legacy_uid`, so ownership in the state still matches |
| Cloud Storage backups every 6 h | `take_backup()` snapshots in `app_state_backups`, newest 80 kept |
| Scheduled functions | database scheduler (below) calling the function with `x-cron-secret` |

### One-time setup on the Supabase project (needs your project; not done from the sandbox)
1. `supabase secrets set CRON_SECRET=<a random string of 20+ characters>`, then `node scripts/build-edge.mjs && supabase functions deploy api`.
2. Run once in the SQL editor (replace the two values; this stores the secret in your database, so only do it on your own project):
```sql
create extension if not exists pg_cron; create extension if not exists pg_net;
select cron.schedule('ladder-sweep', '0 * * * *', $$ select net.http_post('https://<ref>.supabase.co/functions/v1/api/ladderSweep', '{"data":{}}'::jsonb, headers := '{"Content-Type":"application/json","x-cron-secret":"<CRON_SECRET>"}'::jsonb) $$);
select cron.schedule('backup', '0 */6 * * *', $$ select take_backup() $$);
```

### Not yet confirmed against a real project (check on first run)
- Ending a person's other sessions (`DELETE /auth/v1/admin/users/<id>/sessions`) is best effort and unconfirmed. Admin removal does not depend on it (the right is read live); a captain whose password was reset may keep an old session until it expires.
- Edge Function database access through `npm:pg` and `SUPABASE_DB_URL`, and the account admin API calls, are tested only against fakes.
- Backups lose the readable registrations `.txt` the Firebase version also wrote.

### Still to move
`syncPprcUtr` (rewrites PPRC ratings; needs the PPRC player data as live Postgres tables rather than a Firebase copy) and everything in the browser (sign-in, writes, live updates) and in the removal of Firebase.

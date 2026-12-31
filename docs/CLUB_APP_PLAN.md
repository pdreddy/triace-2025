# PPRC Club app: one app, one login, roles

Status: proposal for review. Nothing here is built yet. Decisions marked **(decided)** came from the owner; everything else is a proposal to confirm before the step that needs it.

## 1. What it is

One installable app for Prosper Premier Racquet Club. A person signs in once and sees what their role allows. The public can browse without signing in. The PPRC logo and the TriAce 2026 look (court blue, lime, Archivo, day and night) are the club's look everywhere.

## 2. Modules (decided)

| Module | What it holds | Today |
|---|---|---|
| **Club home** | Player Home: the next thing for me in every module | `/home` |
| **TRIACE** | Both formats stay: the 2026 group format (Groups A and B, round robin, two playoff tiers) and the tier league (GOAT and Rising by combined UTR). Registration, rules, schedule, enter score, standings, playoffs, history, champions | `/triace`, `/league`, `/schedule`, `/scoring`, `/register`, `/tiers`, `/rules` |
| **Singles Ladder** | Season, challenges, results, rank movement | `/ladder/*` |
| **Players** | PPRC players, ratings, rankings, player pages, partner board | `/players`, `/pprc`, `/rankings`, `/partners` |
| **KOC** | Auction, teams, scores, standings. To be moved in (decided), last | `/koc/` (its own Firebase app) |
| **Admin** | One console for every module | `/admin`, `/ladder/admin` |

## 3. One login, roles (decided: one account per person)

One Supabase Auth account per person (email or username, one password). Roles live in the account's `app_metadata.roles` (written by the server only, read live from Supabase Auth on every request, so removing a role takes effect at once). This replaces the `club_roles` table first proposed: no extra table or query is needed. Roles are written `player`, `captain`, `admin` or `organiser:<module>`; older accounts keep working (admin flag, captain and player sign-in addresses).

| Role | Can do |
|---|---|
| **visitor** (not signed in) | Read public pages, read rules, post nothing |
| **player** | Own profile, ladder challenges and results, partner board, see own team |
| **captain** | Everything a player can, plus enter and edit their own team's TRIACE scores (scope = team) |
| **organiser** | Run one module: fixtures, dates, approve scores (scope = module: `triace`, `ladder`, `koc`) |
| **admin** | Everything, including roles, backups, data import |

What goes away: the separate team passwords and `/captain`, `/player-login` and `/admin/login` pages become one `/login`. A captain is a person with the captain role for a team. Existing accounts move over with `scripts/postgres/accounts.mjs`.

## 4. Navigation

- Top bar: logo, module switcher, theme, account. Each module has its own tab row (TRIACE: Home, Rules, Register, Schedule, Enter score, League, Players, Rankings; Ladder: Ladder, Matches, Activity, Rules; and so on).
- Phone: bottom tab bar for the current module, module switcher in the top bar.
- Admin appears as a module only for roles that have it.

## 5. Data

- One Postgres database on Supabase (done for TRIACE, ladder and PPRC). KOC joins it in the last phase.
- State stays in `app_state` documents for now. Moving each module to typed tables is a later, optional step; do it per module only when a query needs it.

## 6. Remove first (nothing deleted yet; confirm each)

Candidates, found by reading the code. Each gets a check before removal (grep for use, tests green).

1. Second and third sign-in pages and flows once `/login` exists (`CaptainLogin`, `Login`, player login) and the team-password code in the backend.
2. One-time import tooling after go-live: `scripts/postgres/*` import steps, `scripts/migrate-pprc.mjs`, `scripts/convert-season1.mjs`, `migrate-postgres.sh`.
3. Historical review docs: `docs/TECH_REVIEW.md`, `docs/ARCHITECTURE_REVIEW.md`.
4. Old local-demo and test helpers that only served Firebase (check `scripts/` and `tests/`).
5. `koc/legacy`, `koc/functions` and the root `firebase` dependency, after KOC is moved.
6. Duplicate pages that two formats share (for example the League subtabs and the new Schedule and Enter score pages): keep one front door per task, keep both formats behind it.
7. The branch clutter: `codex/*` branches that are merged or abandoned.

## 7. Steps (each ends with tests, build and a screenshot check)

1. **Clean up (done):** removed the two historical review docs, the unused Python `reference/ladder` stub and the duplicate `run-all.sh` launcher (the three commands left are `run-local.sh`, `check-local.sh`, `ship.sh`). Items 1, 2, 5 and 7 of section 6 wait for their own steps; the merged and abandoned `codex/*` and `claude/*` branches need your say-so before they are deleted on GitHub.
2. **Roles and one login (done):** `@pprc/core/roles.js`, roles on the caller, admin-only `setRoles`, one `/login` page (`signInAny` tries admin, captain and player accounts in turn); `/captain`, `/player-login` and `/admin/login` redirect to it.
3. **Club shell:** top bar with module switcher, per-module tabs, Player Home as the club home, one admin console.
4. **TRIACE tidy:** one front door for each task across both formats; registration, schedule, enter score and rules in one flow.
5. **Players and ladder:** same shell and roles; player profile page owns both ratings and ladder standing.
6. **KOC move:** read the KOC data model (never touch `clubs/koc` live data; you export it), design tables, rebuild screens in the shell, switch over, then delete the Firebase code.
7. **Go-live:** the checklist in `docs/GO_LIVE.md`.

## 8. Open questions

- Is KOC data allowed to be exported by you from the live project, or should the move wait for a copy?
- Do organisers per module need separate rights from day one, or is admin enough at first?
- Should visitors see ratings and rankings, or only signed-in players?


## 9. Status (end of the overnight run)

- Step 1 and step 2 are done and tested (369 unit tests, 83 browser tests). A ladder organiser (`organiser:ladder`) may now run the ladder; an administrator may everywhere.
- Step 3 (club shell) is done in the small form the code needed: the module switcher (All Formats), per-module tab rows and the phone bar already existed; now the Admin tab shows only to admins, the Ladder Admin tab to ladder organisers, and the sign-in chip says "Sign in" for everyone. Signed-in users carry `roles` in the browser.
- Step 5 (players and ladder) is done as: ladder organiser rights end to end, plus the People and roles screen. A combined player profile page is not built. Step 4 (TRIACE tidy) is done in a small form: Schedule and Enter score are the front doors and point to the tier league view when it is running; the League subtabs stay for standings, tiers and groups. Step 5 (players and ladder screens) are NOT done: they are screen redesigns that need your eyes, so they were left for a session where you can review each one.
- Step 6 (KOC move) needs your KOC data export; step 7 (go-live) needs your Supabase project. Neither was started.
- Roles screen: Admin → People and roles (organiser per module); shown only on the live service, not in the demo.

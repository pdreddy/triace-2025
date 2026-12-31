# Traice

A mobile-friendly tennis tournament app built with React, Vite, and Supabase (Postgres, Auth and one Edge Function). Includes a swipeable rules homepage (`/`), registration (`/register`), public tier lists (`/tiers`), admin login (`/admin/login`), and the protected dashboard (`/admin`).

## PPRC Player Home and Singles Ladder

The app opens at `/home` (Player Home) with a card for each format: TRIACE 2.0 and the Singles Ladder are active, PO and
KOC are reserved. TRIACE keeps every earlier URL. The Ladder (`/ladder`, organizer tools at `/ladder/admin`) has
per-season configurable rules enforced by the `ladderAction` function. Setup, data model, identity mapping,
rules configuration and versioning, security rules, deployment order and tests are in
[docs/SINGLES_LADDER.md](docs/SINGLES_LADDER.md). To create a draft season from the real Ladder 2026 roster:
`node scripts/ladder-setup.mjs --database-url <url>` (a read-only plan; add `--write` to create it).

## Quick local test — no account required

Use Node.js 24.12+ (below 25) for the web app and tooling.

```sh
npm ci
cp .env.demo.example .env.demo.local
```

Edit `.env.demo.local` and set `TRAICE_ADMIN_PASSWORD` to a local test password of at least eight characters. Quote values containing `#`, e.g. `TRAICE_ADMIN_PASSWORD="your-local-password"`. Do not prefix this password with `VITE_`; those variables are public browser configuration.

```sh
npm run demo
```

Open the address printed by Vite (default local port 3000). Sign in at `/admin/login` with username **`reddi2026`** and the password you set. In this prepared workspace, `.env.demo.local` already contains the requested temporary local admin password. It is ignored by Git and never sent to the browser.

This mode runs a local server with cookie-based admin sessions, protected APIs, and file persistence in `.local-demo/state.json`. Public responses mask Ace names by default; an admin can publish or hide them by saving the masking setting. It uses exactly the same validation, tier assignment, configuration, and recalculation operations as the Edge Function. It does **not** use Supabase or establish that your live Supabase project is configured. The banner always identifies it as local demo mode. It binds to loopback and must not be deployed or exposed as a production server.

The local data directory and environment files cannot be served by the Vite server. To reset local test data, stop the server and remove only `.local-demo/`. This deletes local demo registrations, not the real database data. Demo sessions expire after eight hours or when the server stops. Restart the demo after changing its username or password.

For the actual Group A roster, three practice pairings and six password-based player logins, run `npm run demo:group-a`. See [Group A local testing](docs/SINGLES_LADDER.md#actual-group-a-data-with-six-local-player-logins). This uses a separate local data folder.

## Automated checks

```sh
npm test
npm run build
```

Install Playwright Chromium once on your own machine:

```sh
npx playwright install chromium
npm run test:browser
```

On a Linux machine with system Chromium, run `CHROMIUM_PATH=/usr/bin/chromium npm run test:browser` instead. The browser suite starts its own local demo on port 3100 with an isolated data directory and a test-only password. It tests registration, promotion, public privacy, denied private/admin access, username sign-in, CSV, tier management, safe removal, recalculation, registration closure, sign-out, and mobile layout. It does not touch the live database.

`npm run check` runs unit tests, a production build, static PWA checks, browser tests, and offline PWA tests. Browser installation is a prerequisite.

## Running on Supabase

The app runs on one Supabase project: Postgres for the data, Supabase Auth for sign-in, and one Edge Function (`api`) for every save. The design, the phases and the one-time setup are in [docs/SUPABASE_APP.md](docs/SUPABASE_APP.md); the database in [docs/POSTGRES.md](docs/POSTGRES.md).

1. **Project.** Create a Supabase project. Under Authentication → Sign In / Providers keep **Email** on and switch **Allow anonymous sign-ins** on (visitors use it).
2. **Database.** `bash migrate-postgres.sh` installs the tables and functions and loads the data (it asks once for the connection string and keeps it in `~/.pprc-database-url`).
3. **Web settings.** Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (both public values) in `.env.local` for your computer and in Netlify's environment variables for the live site. Never put the `service_role` key in a `VITE_` variable.
4. **Edge Function.** `bash ship.sh` runs the tests, builds, and deploys it (`bash ship.sh --dry-run` first). Secrets and the hourly schedule are one-time steps in docs/SUPABASE_APP.md.
5. **First administrator.** Create the user `reddi2026@traice.local` in Authentication → Users with a **unique password you choose** (12+ characters), then mark it as an administrator in the SQL editor:

   ```sql
   update auth.users set raw_app_meta_data = raw_app_meta_data || '{"admin": true}' where email = 'reddi2026@traice.local';
   ```

   Further administrators are created in the app (Admin → Administrators). The login form maps the public alias in `VITE_ADMIN_USERNAME` (default `reddi2026`) to `VITE_ADMIN_EMAIL`; it also accepts a full email address. No password is hardcoded.

### Where the data lives
Season 2 (the live tournament and its closed seasons) and Season 1 (the imported legacy season) are two parts of one JSON document, `traice2_0`; the Singles Ladder is the document `traice2_0/ladder`. Every save runs the same pure rules from `@traice/core` and `@ladder/core` against the document under a lock, and retries if someone saved at the same moment. History (matches, ratings, seasons) is in typed tables. **Admin → Data & Supabase** shows the project and where Season 1 is loaded from; until it is copied into the database, Season 1 uses the snapshot bundled with the app.

### Change admin credentials safely
- Use Supabase → Authentication → Users to change an administrator's email or send a password reset, or Admin → Administrators in the app.
- Removing someone's administrator right takes effect at once: the server checks the right on every request, not the token.
- Never commit keys. The `service_role` key and the database connection string stay on your computer or in the host's secrets.

## Database model and privacy

The document key avoids dots: the logical root `traice2.0` is stored as **`traice2_0`**:

```text
traice2_0/
  settings/                 registrationEnabled, aceNameMaskingEnabled,
                            minPlayerUtr, maxPlayerUtr
  configRevision            optimistic configuration concurrency version
  tierConfig/{tierId}/      name, minCombinedUtr, maxCombinedUtr, sortOrder, active
  registrations/{teamId}/   captain, ace1, ace2, whatsappPhone, ace1Phone, ace2Phone, combinedUtr, selectedTier,
                            assignedTier, registeredAt, ownerUid, teamId
  tiers/{tierId}/teams/{teamId}/
                            captainFirstName, captainUtr, ace1Utr, ace2Utr,
                            combinedUtr, assignedTier, registeredAt, teamId
```

All UTR values are **integer hundredths** (`1700` = 17.00), including tier configuration. UI, CSV, and messages display normal decimal UTR. This makes range endpoints exact. A player supplies a required UTR/singles rating and an optional doubles rating; the higher counts, unless the two are more than 1.75 apart, in which case their average counts (rounded to the nearest hundredth, `playerUtr` in `functions/lib/tournament.js`). Default tiers are Rising 11.50–17.50 and GOAT 17.50–22.00; a combined 17.50 goes to GOAT by tier order. The captain supplies a first name only. Ace full names remain in private registrations and appear in public tier records only when the admin disables masking. Anonymous browser authentication supplies the owner UID server-side; clients cannot choose it.

The public projection contains no owner UID or player phone numbers. Ace names appear only when the saved masking setting is off; saving the setting immediately rebuilds public name visibility for registrations made with the current name-publication consent. Earlier registrations remain masked. Public pages read only `settings`, `tierConfig`, `configRevision`, and `tiers`. Private records are readable only with `admin: true` or by the team's owner. The `registerTeam` callable authenticates an anonymous or signed-in user and validates their payload before atomically creating both records. `saveConfiguration` and `recalculateTiers` require an admin claim. Direct client writes are denied, so clients cannot bypass assignment validation, alter settings or inject names into public records. This intentionally enforces registration creation through the backend rather than permissive direct-write rules.

The server transaction creates or moves both private/public representations in one commit. Retrying the same team ID with the same payload and owner is idempotent. New registrations use new random IDs, so an anonymous user can register more than one team. Anonymous auth alone is not an anti-spam identity check; enforce appropriate rate limits (Supabase Auth settings) or event-specific admission controls before a public event. Full tournament transactions are suitable for a small event; assess transaction size/contention before scaling to very large datasets.

Masking enabled means admin cards hide Ace names by default, with an authenticated reveal control/private details. Masking disabled shows names in the admin dashboard. Admin cards and the private CSV show the division preference and all three WhatsApp numbers; the admin team editor can change names, UTRs, phone numbers and division choice. Public pages never disclose phone numbers. Ace names follow the saved masking setting. CSV is available only to an authenticated admin who has private-record read access. Spreadsheet formula prefixes are escaped.

## Tier assignment and administration

- Exactly three players. Every required UTR must be numeric, positive, and within configured individual bounds (default 0.01–16.50); at most two decimal places.
- Defaults: GOAT 17.50–22.00, Rising 11.50–17.50, inclusive; GOAT takes priority at the shared 17.50 boundary.
- Registration displays checkbox-style choices for one division preference: GOAT only, Rising only, both, or the highest eligible tier. A GOAT-qualified team may enter GOAT, Rising, or both public lists; a Rising-qualified team cannot enter GOAT. GOAT only stays in GOAT regardless of team count. The separate GOAT-preferred fallback uses Rising only when the team's UTR does not qualify for GOAT. Recalculation preserves the chosen preference when still eligible.
- For overlaps, lower `sortOrder` is higher priority; each tier must have a unique order. Tier IDs are immutable; names, ranges, order, and active status are editable. Up to 20 tiers are supported.
- Totals in gaps or outside all active ranges cannot register. Existing teams can become **Unassigned** after a configuration change and recalculation; they stay in private records and disappear from public tier paths.
- Saving masking changes immediately updates public name visibility. Use **Recalculate Tiers** after changing ranges or active tiers to update existing teams. It rebuilds the entire public tier tree from private registrations, removes stale entries, updates private assignments, and returns reviewed/moved/unchanged/unassigned counts. `moved + unchanged = reviewed`; `unassigned` is a subset that may include unchanged unassigned teams.
- To remove a populated tier safely: deactivate it, save, recalculate, then remove it and save again. Removal is checked on the server, not just disabled in the UI.
- Config revisions reject stale writes from another admin session. Reload saved settings to resolve a conflict rather than silently overwriting someone else’s changes.

## League: fixtures, results and standings

- **Fixtures.** In Admin → League & results, *Generate fixtures* builds a round-robin schedule for a tier from its current teams (every team plays every other team once; an odd count gets a bye each round). Regenerating a tier that already has submitted or final results asks for confirmation and clears them.
- **Scores.** Each round-robin encounter has three courts (Singles, Doubles 1, Doubles 2); the team winning two of three wins the encounter. Singles is one 8-game pro set (tiebreak at 7-7); doubles is best of three short sets to 4 (7-point tiebreak at 3-3), and if the first two sets split the third is a 10-point match tiebreak or a full short set. Scores are entered per set and checked by `functions/lib/scoring.js` (unit-tested in `tests/unit/scoring.test.js`); see `docs/SCORING_REQUIREMENTS.md`. The captain is the browser that registered the team (its anonymous Supabase user, stored privately in `traice2_0/teamsByOwner/<uid>`). Either captain can submit a score from the League page; it shows as *Awaiting approval* until the admin approves or rejects it in Admin → League & results. Admin entries and corrections are final immediately. If a captain clears their browser data, the admin enters the score instead.
- **Standings.** Computed from final results: 1 point per encounter win (the admin setting scales the points shown); only approved results count. Ties break on head-to-head, then court difference, game difference and games won. The table shows courts and games won and lost. The playoff line is drawn under 4th place when the tier has more than 7 teams, otherwise under 3rd.
- **Lineups.** Every score includes each team's lineup: the Doubles 1 pair and the Doubles 2 partner. Everything else follows from the rules: in the round robin, Doubles 2 is the player who sat out Doubles 1 plus the chosen partner, and Singles is the Doubles 1 player left out of Doubles 2. In the playoffs (five courts: Singles 1, Doubles 1, Singles 2, Doubles 2, Doubles 3), Singles 1 is the player who sat out Doubles 1, Singles 2 is the one left out of Doubles 2, and the two singles players play Doubles 3, a single 10-point tiebreak. All five courts are scored and the team with 3 wins advances.
- **Playoffs.** Admin → League & results → *Create playoffs* seeds the bracket from the standings: top 3 (Eliminator 2nd v 3rd, then 1st v the winner) or top 4 when the tier has more than 7 teams (SF1 1st v 3rd, SF2 2nd v 4th, then the final). Winners move into the final automatically when results become final; correcting a feeder result resets the final.
- **Team profiles.** `/team/<teamId>` shows the players with counted UTR and live rating, record, position and every fixture.
- **Triace rating and player pages.** Each player starts at their counted UTR. After every final match with a lineup, the rating moves by `K × (games share − expected)`, where the expected share comes from the rating gap (`1 / (1 + e^(−gap / 0.75))`) and K is 0.30 for singles, 0.24 for doubles (pair average, both partners move equally) and 0.12 for the super tiebreak. A match tiebreak to 10 counts as one game. `/players` ranks every player with search, tier filter and sorting; `/player/<teamId>/<role>` shows the rating trend and full match history. This is the league's own rating, not an official UTR.

- **League rules (Admin → League & results).** Every league rule is set there: the singles/doubles gap before averaging (default 1.75), points per encounter win (1), the singles minimum (40% of match days, rounded down), and the playoff size (top 4 above 7 teams, otherwise top 3). They are stored in `traice2_0/leagueRules` and read by the rules cards, registration, standings, playoffs and the singles check. Tier ranges on the rules cards come from the saved tier configuration. Run *Recalculate Tiers* after changing the gap so existing teams are re-rated.
- **Manual playoff mapping.** Under each tier, choose the bracket (top 4, top 3 or a two-team final) and the team in every seed slot. Slots are prefilled from the standings; players below the singles minimum are listed as a warning before you create the bracket.
- **Singles minimum.** Team pages show each player's singles days against the requirement (eligible, needs N more, or can no longer reach it), counted from final results that include a lineup.
- **Seasons and history.** Admin → League & results → Season: rename the current season, or close it. Closing saves a public snapshot to `traice2_0/seasons` (teams, fixtures, playoffs, champions, the rules used) and a private copy of the registrations to `traice2_0/archive` (admin only), then clears teams and fixtures for the next season. Settings, tiers and league rules carry over. `/history` lists past seasons with champions; each season page shows its final standings and playoff bracket.

- **Match dates and deadlines.** Under each tier in Admin → League & results, set the date round 1 starts and the days per round. Round *r* starts `start + (r − 1) × days` and is due `days − 1` later; a deadline lasts to the end of that day anywhere on earth. Fixtures show their due date and turn red when overdue; the admin can move one fixture's deadline. A result counts as on time if the first captain submission (or the admin's entry) arrived by the deadline, and late results are marked.
- **Challenge rule (provisional).** By default, a team in places 5–6 can challenge one team in places 2–4, once per season, before the last 3 rounds, and only if every round already due was completed on time. Match dates must be set. The challenge is a normal three-match encounter with its own deadline; if the challenger wins, the two teams swap places in the table (marked ⇅), and it never adds points. Every limit, and the rule itself, can be changed or switched off in League rules.
- **Captain logins.** Registering asks the captain for a private last name and creates a login that follows a simple pattern: **username** = first 4 letters of the captain's first name + first 3 letters of Ace 2's name (Arjun / Raj Mehta → `arjuraj`; a taken name gets a number, `arjuraj2`), **password** = first 3 letters of the last name + first 3 letters of the first name + 4 random digits (Arjun Rana → `ranarj4172`, 10 characters). The login is shown once with Copy, Download and Print buttons, and the captain must confirm it is saved. Typing is forgiving: capitals, spaces, hyphens and a `#` are ignored. Captains sign in at `/captain` on any device to submit scores and manage their team. It is a Supabase email-and-password account with a made-up address (`<username>@captain.traice.local`) created by the `registerTeam` function; the password is never stored by the app. If the login cannot be created the team is still registered (login pending) and the admin creates it with **Reset login**. The admin sees each team's username and can **Reset login** (new random digits, old sessions signed out, shown once) via `resetCaptainLogin`; withdrawing a team deletes its login. One browser can register at most 3 teams. Because the pattern is built from names, the 4 random digits are the secret: 10,000 possibilities plus Supabase's sign-in rate limits. There is no email recovery; a captain who loses the login asks the admin. Helpers: `functions/lib/captainLogin.js` (server) and `captainAccount.js` (browser-safe).
- **Editing and withdrawing teams.** The admin can edit any team (names, singles/doubles UTR, tier choice) or withdraw it from the team's card. A captain can do the same from their team page until fixtures are scheduled. A change that would move a team with fixtures to another tier is refused. Withdrawing removes the team and its unplayed fixtures; its finished results stop counting; a private copy is kept under `traice2_0/withdrawn`. A team in an unfinished playoff can't be withdrawn until the playoffs are recreated without it.

League logic lives in `packages/traice/src/league.js` (unit-tested in `tests/unit/league.test.js`), with the Edge Function callables `generateFixtures`, `generatePlayoffs`, `submitResult`, `reviewResult`, `saveLeagueRules`, `manageSeason`, `setSchedule`, `moveFixture`, `issueChallenge`, `updateTeam`, `withdrawTeam` and `resetCaptainLogin`. After pulling this change, redeploy the Edge Function (`bash ship.sh`) and rerun `bash migrate-postgres.sh` so the public-field allowlist is current; `fixtures`, `leagueRules`, `season`, `seasons` and `schedules` are publicly readable, each registration is readable by its own captain devices, `teamsByOwner/<uid>` is readable only by that user, and `archive` only by the admin. Running *Recalculate Tiers* once rebuilds the captain index for teams registered before this change.

## Source organization

- `src/pages/`: registration, public tier list, login, dashboard.
- `src/components/`: shared fields, messages, privacy-aware team cards.
- `src/hooks/`: authentication, public tournament and private-registration subscriptions.
- `src/services/`: the Supabase service and the local demo adapter.
- `packages/traice/src/tournament.js`: shared pure validation, assignment, atomic state transformations, and CSV logic.
- `supabase/functions/_shared/` and `supabase/functions-src/api.js`: the authenticated callable endpoints and locked database updates (the Edge Function).
- `scripts/`: local demo server plugin, the Edge Function build, the one-time Postgres migration tools.
- `tests/unit/`, `tests/browser/`: domain checks (including real in-memory Postgres) and local end-to-end checks.

## Rules homepage and mobile installation

The homepage shows the official rules as ten native flash cards (`src/rules/cards.jsx`), styled by the same design system as the rest of the app (`src/styles/app.css`). Swipe, the arrow keys, the dots or the Next button move between cards. Visitors must view all ten sections and agree below the document before the Register tab and route become available. The backend also requires the rules-accepted flag. The supplied challenge rule remains marked provisional. The web app includes a manifest and production-only service worker for installation and offline access to the app shell; registration still requires a live connection.

## Deploy the web app to Netlify

Connect this repository to Netlify. `netlify.toml` builds with Node 24, publishes `dist`, and rewrites client routes to `index.html` (and `/koc/*` to the KOC page). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Netlify's environment variables. The exact uploaded `triace-rules.html` is in `reference/`.

Netlify hosts only the web app. Before live registration deploy the Edge Function with `bash ship.sh` and make sure anonymous sign-in is on.

### Faster local checks and deployments
`bash check-local.sh` runs the local checks; `bash ship.sh --dry-run` runs the tests, the build and the Edge Function build without deploying; `bash ship.sh` deploys the Edge Function (it refuses uncommitted changes).

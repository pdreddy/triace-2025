# Go-live checklist

Run the automated part first, then work through the accounts-only steps.

```bash
npm test
npm run build
npm run check:pwa     # installable + works offline
npm run test:pwa      # real browser: installs, then every page opens offline
npm run check         # everything: unit, build, PWA, browser tests
```

## 0. Deploy in one command

```bash
bash ship.sh --dry-run    # tests, build and the Edge Function build; deploys nothing
bash ship.sh              # the same, then deploys the Edge Function "api" to your Supabase project
```

It refuses to deploy with uncommitted changes or failing tests. The site itself is built by Netlify from git. The one-time Supabase setup (secrets, the hourly schedule) is in [SUPABASE_APP.md](SUPABASE_APP.md).

## Where to enter data (live site)

All of this is in the browser, on the **Admin** page (sign in at `/admin/login`). Nothing below needs a rebuild or deploy unless it says so.

| What | Where |
| --- | --- |
| Registration open or closed, name privacy, minimum and maximum player rating | Admin → **Registration & privacy** |
| **Early bird**: on/off, opening date, last day, late fee in dollars | Admin → **Early-bird registration** (saved instantly; shown on the rules, the registration page and a bar on every page) |
| Tier names and rating ranges, add or remove tiers | Admin → **Tier configuration**, then **Recalculate tiers** |
| Registered teams: view, edit, search, export, withdraw | Admin → **Private registrations**; **Captain only** hides the other players |
| A captain lost their login | Admin → **Private registrations** → the team's card → **Reset login** (shown once; send it to the captain) |
| League rules (points, playoff spots, challenge rule), season name, schedule dates, create fixtures, approve scores, playoffs, close a season | Admin → **League & results** |
| Scores | Captains: **Captain** sign-in, then **League → Fixtures**. Admin: enter or approve in **League & results** |
| **Partner board** (players looking for a team, teams needing a player) | The public **Partners** page. **Only the admin can remove posts**: signed in as admin you see a **Remove** button on every post. Posters cannot remove their own, so posts also disappear on their own after 30 days. The poster or the admin can mark a post **Picked** (and say by whom), which shows it publicly under the Picked tab for 14 days and frees the poster's slot. Poster and replier numbers are private (only the poster and the admin can read them) |
| Season 1 history in the database | Admin → **Data & Supabase** → **Copy Season 1 into the database** (once) |
| Season 1 winners, squads, Super Six details | `src/data/season1-table.json`, then deploy (these are code files) |
| Supabase project | `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `.env.local` and Netlify (see README) |
| The admin password | Supabase → Authentication → Users, or Admin → **Admins** |

> **Registration safeguards:** one browser can register at most 3 teams (ask the admin for more). If a captain login cannot be created (for example Email sign-in is switched off), the team is still registered with a "login pending" note and the admin creates the login later with **Reset login** on the team card. Teams without a login show "not created yet" there.

> **Quickest way to see what is wrong on the live site:** open `/status` (also linked from the admin sign-in page and from Admin → Data & Supabase). It checks the Supabase project, the database, the Edge Function and this browser's account, and offers a report to copy.

## 1. Supabase project (needs your Supabase account)

- [ ] Project created; `bash migrate-postgres.sh` run against it ("All counts match").
- [ ] Authentication → Sign In / Providers: **Email** on, **Allow anonymous sign-ins** on.
- [ ] Authentication → URL Configuration: add your live hostname (Netlify).
- [ ] Edge Function secrets and the hourly schedule set (docs/SUPABASE_APP.md, "One-time setup").
- [ ] Netlify environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set (both public). The `service_role` key is never put there.

## 2. Admin account (needs your Supabase account)

- [ ] Authentication → Users: create `reddi2026@traice.local` with a **new, unique password**.
- [ ] Mark it as an administrator in the SQL editor: `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"admin": true}' where email = 'reddi2026@traice.local';`
- [ ] Sign in on the live site; confirm the **Admin** page opens.

## 3. Deploy

```bash
bash ship.sh
```

Deploy the Edge Function **before** the web app goes live: the first visit calls `bootstrapTournament`.

## 4. Load the data

- [ ] Open **Admin → Data & Supabase**: it should show your project.
- [ ] Press **Copy Season 1 into the database** once. The panel then says "Database · 73 matches".
- [ ] **Admin → Registration & privacy**: set registration open/closed, name masking, and check tier ranges.
- [ ] **Admin → League & results**: rename the current season (Season 2).

## 5. Smoke test on the live site (phone and laptop)

- [ ] Rules page → agree → Register a test team → save the shown username and password → tier list shows the team.
- [ ] On a second phone: **Captain** → sign in with that login → League shows the team's fixtures and score entry. In Admin, **Reset login** gives a new password and the old one stops working. Then withdraw the test team (its login is deleted with it).
- [ ] Champions and Past seasons show Season 1 (and the Super Six).
- [ ] Install the app (Android Chrome: menu → Install app; iPhone Safari: Share → Add to Home Screen). Switch to airplane mode: pages still open and show the "saved data" banner.
- [ ] Admin → Teams → **Captain only** hides the other players and the CSV export.
- [ ] Update test: deploy a small change and confirm the "A new version is ready" banner appears in the installed app.

## 6. After launch

- [ ] Remove any test teams. Keep Supabase usage alerts on.
- [ ] Watch the Edge Function logs (Supabase → Edge Functions → api → Logs) for the first registrations.
- [ ] Next version: dedicated Schedule and Score entry screens (placeholders are in the League page).

## Dates, auto-schedule and more admins (Admin → Dates / Admins)

- **Dates tab**: registration opens / last registration day (registration closes itself), season start, days per round, weeks before playoffs, and **buffer weeks** written as `round:weeks` (for example `3:1, 6:2` = one free week after round 3, two after round 6). Early-bird dates stay in Settings.
- **Auto-schedule all tiers** creates round-robin fixtures for every tier with two or more teams and dates every round from the calendar. Run it again after changing the calendar: fixtures with results are never deleted, and a tier whose teams changed after results exist is skipped (regenerate it by hand).
- **Add buffer** pushes every later round back by the weeks you choose (rain-off, holiday). A single match can still be moved from the League tab.
- **Admins tab**: add an administrator by sign-in name (they sign in at `/admin/login` with that name); the 12-character password is shown once. Reset password and Remove are there too; you cannot remove yourself or the last admin.
- New backend functions: `saveCalendar`, `autoSchedule`, `addBufferWeeks`, `listAdmins`, `createAdmin`, `resetAdminPassword`, `removeAdmin`. Deploy with `bash ship.sh`. Deploy a reviewed merged rules file separately (the `calendar` node needs the new rule), then the site.

## Backups

- **Admin → Teams → Save as text file**: a readable `.txt` list of every team with phone numbers, grouped by tier (open it in Notes or print it).
- **Admin → Teams → Download full backup**: one JSON file with every registration (private details), fixtures, results, calendar and rules, saved on the device you are using. Do this before and after the event.
- **Automatic**: the database takes a snapshot of every live document every 6 hours (`take_backup()`, scheduled in the one-time setup) and keeps the newest 80. **Admin → Backup now** takes one on demand. Snapshots are in the table `app_state_backups`, readable only with the service role.
- Also turn on Supabase's own backups (Project settings → Database → Backups; daily backups need a paid plan).

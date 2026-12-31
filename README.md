# PPRC club app

This branch runs on Node 24 and PostgreSQL 15 or later. A Supabase Postgres connection works with the same server. React calls a same-origin API for sign-in, public data, private registrations, scores, auctions, and administration. No browser database credentials are required.

## Try it locally

```sh
npm ci
npm run demo
```

Open the URL printed by Vite. The demo uses a fresh in-memory PostgreSQL database through PGlite. The organizer username is `reddi2026`. The terminal prints a random password unless you set `TRAICE_ADMIN_PASSWORD`. Restarting the demo discards its changes. Use `npm run demo:group-a` for the local ladder practice roster. Demo identities and player switching are confined to the local demo.

## Run with persistent data

1. Create a dedicated database. With Supabase, use the direct connection or session pooler URI from Connect. Use TLS with certificate verification for remote connections.
2. Copy `.env.example` to `.env.local`. Set `DATABASE_URL`, `APP_ORIGIN` (the actual browser origin, including the scheme and port), `TRAICE_ADMIN_USERNAME`, and a unique `TRAICE_ADMIN_PASSWORD` of at least 12 characters. For a hosted instance use server-side secrets and an HTTPS origin. Keep credentials out of variables beginning with `VITE_`.
3. For an existing club, follow [the import guide](docs/POSTGRES.md) **before** initializing empty tournament documents. For a fresh club, proceed directly to setup.
4. Run the following from the repository root.

```sh
npm run db:setup
npm run build
npm start
```

Setup requires a database owner with permission to create schemas, tables, and functions. It seeds the first administrator only when none exists. Remove the bootstrap password from the environment after setup. Rerunning setup keeps existing accounts and documents. The server listens on `PORT` (default 3000). Serve both the API and the built client through this server. For UI development use `npm run dev` with the initialized database.

## Operations

- TRIACE season sign-in uses a separate password for each team and for the season organizer. Run `npm run db:triace-code -- A1` or `npm run db:triace-code -- ADMIN` on the server to create or rotate one password. Share it privately. Rotating it ends previous season sessions for that role. In demo mode the sample codes are `A1#` through `B9#` and `ADMIN#2026`.
- Organizers can create or link player accounts in Admin → Administrators. Choose an existing PPRC profile and optionally grant access to one TRIACE team. The temporary password is shown once. The same player sign-in provides access to the profile, any linked ladder entry, and the authorized TRIACE team. Existing ladder and captain accounts need an explicit profile link.
- Sign in at `/admin/login`. Use the organizer dashboard to manage registrations, calendars, league results, season history, and other administrators. Captains get a generated password at registration. Reset imported captains' credentials in the dashboard.
- Enroll a player on the ladder before linking a new account. With `PLAYER_PASSWORD` set in the server environment, run `npm run db:player -- username player_id`. The enrollment and player ID must already exist. Unlink a previous identity first if needed.
- Schedule `npm run db:maintenance` hourly for ladder deadlines and expired sessions. Add `-- --backup` on the runs that should create a snapshot. Snapshots keep the last 80 app-state versions inside PostgreSQL. They exclude account credentials and the rating archive. Configure database-level backups and test restoration separately.
- Run `npm test` and `npm run build && npm run check:pwa`. Browser tests use Chromium and isolated demo databases. Install the browser using `npx playwright install chromium` or set `CHROMIUM_PATH` to an installed executable, then run `npm run test:browser` and `npm run test:pwa`.

## Scope

The old hosting setup and authentication provider have been retired on this branch. Existing passwords and sessions do not transfer. No production cutover runs as part of a build.

KOC now shares the club shell at `/koc/`. It supports imported season results, organizer-created seasons and teams, auction sale recording with budget checks, scores, and standings. Its standings use wins followed by court difference. The original standalone KOC app remains on `codex/supabase-app`. Live bid submission, fantasy and prediction games, messaging, sponsorship, rewards, and self-service account flows from that app have not been ported.

See [architecture](docs/ARCHITECTURE.md) and [the PostgreSQL import guide](docs/POSTGRES.md).

The main application uses the Node/PostgreSQL service. The merged `supabase/` Edge Functions and `src/services/supabase.js` are retained from the source branch for review. They are not connected to the active app and do not yet support the shared player account or KOC screens.

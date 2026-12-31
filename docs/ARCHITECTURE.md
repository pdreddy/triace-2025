# Club architecture

## Browser

The app shell owns navigation and route access. Page components orchestrate features under `src/features`. Forms and tables receive data and actions as props. The shared UI package contains presentation primitives. Styles are composed in cascade order from `src/styles/app.css`.

The tournament provider creates a single club service and maintains a public offline snapshot. `src/services/club.js` manages cookies through same-origin fetch, polls active subscriptions, and refreshes account state. Polls serialize requests and deliver an unchanged value once after recovery. Player search and rankings share a list cache, retry hook, and search controls. Only public fields from the tournament model enter local storage. The service worker bypasses both data endpoints.

## Server

Express serves the production client and API together. The Vite development plugin mounts the same router. Local demo mode uses PGlite and a separate fixture loader. The production entry point always requires a PostgreSQL connection.

| Module | Responsibility |
| --- | --- |
| server/api.js | Route dispatch, JSON size limits, origin checks, private read permissions and response handling |
| server/auth.js | Role-specific logins, scrypt password hashes, rate limits, session rotation and revocation |
| server/database.js | Transaction boundaries, schema initialization, document locks, snapshot retention |
| server/tournament.js | Captain provisioning, registration, league and partner actions |
| server/ladder.js | Ladder permissions, canonical player details and deadline sweeps |
| server/ratings.js | Public player data, rating recalculation and historical KOC results |
| server/koc.js | Team budgets, auction assignments, results and optimistic version checks |

Each mutation runs in a transaction on a single database connection. The server locks the relevant document before applying the rules from the workspace packages. Registration and login creation commit together. A failed mutation rolls back. Login failures intentionally commit the rate-limit counter. All account sessions expire after eight hours. Password resets and removal revoke previous sessions.

## Database

The three application documents in `app_state` hold the tournament, singles ladder and KOC competitions. The `club_private` schema stores accounts, session token digests, login counters and operational snapshots. The typed history tables are an import-time view of club data. The player directory and profiles use the current PostgreSQL source documents. Rating uploads update these documents, while historical typed ratings are refreshed during an import.

Use a dedicated database. The application database role needs access to private tables and application state. Browser clients never use this role. Keep HTTPS termination and the configured origin consistent. At a reverse proxy, apply per-client sign-in limits because the built-in limits use the server's immediate peer address.

## Player accounts

Administrators explicitly link a club player account to a PPRC profile in `club_private.player_links`. A player ID is unique to one linked account. An optional TRIACE team assignment grants that account the existing team-level score permissions. The server checks the account session and assignment on every request. It never infers access from player names. Ladder account links are updated when an already-enrolled player is linked, or when a linked player is enrolled.

The PPRC singles and doubles values use the existing club rating engine and imported match history. TRIACE 2026 and KOC scores are not automatically added to the shared rating history yet.

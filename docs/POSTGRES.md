# Postgres migration (branch `codex/postgres`)

The app still runs on Firebase. This branch adds a season-wise Postgres copy of the data and the tools to fill it. Nothing here changes the running app.

## Run it
```bash
bash migrate-postgres.sh --dry-run
```
```bash
DATABASE_URL='postgresql://...' bash migrate-postgres.sh
```
Dry run loads into an in-memory Postgres and prints the counts. The second form replaces the tables in your database (Supabase: Project settings, Database, Connection string, URI). Re-running is safe: the tables are derived, so each run replaces them.

## Where the data comes from
| Source | Key file in Desktop or Downloads (or a folder inside them) | Becomes |
| --- | --- | --- |
| `multiclub-890ea` `pprcMaster`, `pprcClubs` (public paths) | none | the typed tables below |
| `multiclub-890ea` every other root (live TRIACE, ladder, accounts) | `multiclub-890ea-firebase-adminsdk-*.json` | `raw.firebase_nodes` |
| `po-bid` (KOC 3, everything) | `po-bid-firebase-adminsdk-*.json` | `raw.firebase_nodes` |
| `koc2-20fb8` (old KOC 2) | `koc2-20fb8-firebase-adminsdk-*.json` | `raw.firebase_nodes` |
| `clubs/koc` of the shared project | never read (skipped even with the key) | - |

A project without its key file is skipped with a message. Key files are never read by Claude and never leave your computer.

## Shape (db/postgres/schema.sql)
`clubs` → `seasons` (`koc-s2`, `koc-s3`, `triace-s1`, `ladder-y2026`) → `matches` → `match_courts` → `court_players`; `teams` and `team_members` per season; `players` (current ratings, UTR, seeds); `rating_changes` (one row per player per court, the rating after it); `player_season_stats`; `rating_algorithm`. The view `season_end_ratings` gives each player's singles and doubles rating when each season ended. Every match also keeps the original Firebase JSON in `matches.raw`.

```sql
select s.label, count(*) from matches m join seasons s on s.id = m.season_id group by 1;
select * from season_end_ratings where player_id = 'p_uday_p';
```

## Security (Supabase)
Every table has row-level security on and no policies, and the view is `security_invoker`, so the public REST API (anon key) can read and write nothing. The migration and any server code use the database password, which bypasses this. Add policies only for what a page should read, one table at a time.

## Known
- Everything except PPRC matches and ratings is kept as raw JSON for now (`raw.firebase_nodes`, one row per child of each root). Typed tables for live TRIACE, KOC auction, wallets and claims come once we have seen the real data.
- Dry run on the live data: 3 seasons, 181 matches, 753 courts, 2,580 rating changes. One warning: `p_raj_chinta` is still on 6 courts until `bash refresh-pprc.sh` applies the Raj Chinta merge.
- Free-tier notes (check current terms): Supabase free pauses after about a week idle; Firebase Data Connect (Postgres) needs the Blaze plan.
- Switching the app itself to Postgres (data layer, functions, sign-in) is a separate step.

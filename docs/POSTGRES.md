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
| Source | How | Becomes |
| --- | --- | --- |
| `multiclub-890ea` `pprcMaster`, `pprcClubs` (public paths) | no key | the typed tables below |
| KOC's own database `po-bid` (everything) | `po-bid-firebase-adminsdk-*.json` in Desktop or Downloads, never read by Claude | `raw.firebase_nodes` (lossless JSON) |
| `clubs/koc` of the shared project | never read | - |

## Shape (db/postgres/schema.sql)
`clubs` → `seasons` (`koc-s2`, `koc-s3`, `triace-s1`, `ladder-y2026`) → `matches` → `match_courts` → `court_players`; `teams` and `team_members` per season; `players` (current ratings, UTR, seeds); `rating_changes` (one row per player per court, the rating after it); `player_season_stats`; `rating_algorithm`. The view `season_end_ratings` gives each player's singles and doubles rating when each season ended. Every match also keeps the original Firebase JSON in `matches.raw`.

```sql
select s.label, count(*) from matches m join seasons s on s.id = m.season_id group by 1;
select * from season_end_ratings where player_id = 'p_uday_p';
```

## Known
- KOC's live data (`po-bid`) is kept as raw JSON for now; typed tables for its auction, wallet and claim data come once we see it.
- Dry run on the live data: 3 seasons, 181 matches, 753 courts, 2,580 rating changes. One warning: `p_raj_chinta` is still on 6 courts until `bash refresh-pprc.sh` applies the Raj Chinta merge.
- Free-tier notes (check current terms): Supabase free pauses after about a week idle; Firebase Data Connect (Postgres) needs the Blaze plan.
- Switching the app itself to Postgres (data layer, functions, sign-in) is a separate step.

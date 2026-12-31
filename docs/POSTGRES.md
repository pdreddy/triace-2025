# Postgres database and the one-time import

The app runs on this database (Supabase Postgres). This page covers the season-wise tables and the tools that fill them once from the old Firebase exports; the live app side is in SUPABASE_APP.md.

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

## One command
Easiest source: the three console exports (`koc2-20fb8-default-rtdb-export.json`, `multiclub-890ea-default-rtdb-export.json`, `po-bid-default-rtdb-export.json`, Firebase console → Realtime Database → ⋮ → Export JSON) in Desktop or Downloads, or one folder inside them. If `koc2-20fb8-…export.json` is found, the script uses the exports: no key files, no network, nothing written to Firebase; the PPRC data (ratings, names, Ladder 2026) is rebuilt from the KOC export on every run, and `clubs/koc` is dropped from memory and never saved. Without the exports it falls back to key files, below.

```bash
bash migrate-postgres.sh --refresh      # rebuild PPRC data in Firebase, export all projects, load Postgres, verify
bash migrate-postgres.sh                # same without the Firebase refresh
bash migrate-postgres.sh --dry-run      # nothing written anywhere
```
The first real run asks for the Supabase connection string once (hidden) and keeps it in `~/.pprc-database-url`, owner-only, outside the repo.

## Roadmap: moving the app to Postgres
Each phase ships on its own and has a check; Firebase stays the source of truth until phase 6, so every phase can be undone.

| # | Phase | Check before the next | Undo |
| --- | --- | --- | --- |
| 0 | Data copy, season-wise, locked (done) | counts match Firebase: 3 seasons, 181 matches | drop the schema |
| 1 | Refresh + full copy in one command (this script) | `--refresh` run: Ladder 2026 appears, no `p_raj_chinta` warning | rerun |
| 2 | Typed tables for old KOC (`koc_s2`, `koc_s3`, auctions, users) from `raw.firebase_nodes` | row counts equal the raw nodes' children | rerun |
| 3 | Keep Postgres in step: run the migration on a schedule, add a count-diff check against Firebase | diff is zero for a week | stop the schedule |
| 4 | Read-only screens (Rankings, PPRC players, season history) read Postgres behind a flag | same numbers on both sources for the same player, side by side | flag off |
| 5 | Sign-in (Supabase Auth) and writes (registration, score entry) via Supabase functions, with RLS policies per table | each write path tested on a staging project first | flag off |
| 6 | Cutover: Firebase read-only, then retired | a full tournament round run on Postgres | switch back (Firebase was never written to during 4) |

Phases 4 to 6 each get their own branch and plan before work starts.

# PPRC master data, multi-club layout and rating algorithm

## Database

The directory, ratings and profiles are read from PostgreSQL. See the [import guide](POSTGRES.md) for initial setup and the [architecture guide](ARCHITECTURE.md) for data ownership. Public results and the player directory are available without sign-in. Only administrators can submit UTR updates.

## The rating algorithm (`packages/pprc/src/pprc.js`, version 2: UTR-style)
One function, `computePprc({ players, matches })`, rates every court from every club together. It works the way UTR does:
- **A court's performance** is the opponents' level plus a margin from the share of games won: an even share is the same
  level, winning 92% of the games is 2.0 above (the share is limited to 8%..92%, so one 8-0 cannot say more than that).
  A win is never rated below the opponents' level. Tiebreak points are not games; a match tiebreak counts as one.
- **Doubles** performances are worked out from the pair's level and split between the partners, so a strong partner does
  not inflate your rating. Singles and doubles are rated **separately**; `overall` is the plain average of the two. A win never lowers a rating and a loss never raises one.
The leaderboard is at `/rankings` (overall, singles or doubles; club filter; verified players only by default).
- **The rating is a weighted average of performances.** Recent courts count more (half as much every 150 days), courts with
  more games count more (up to 16), and courts against opponents whose own rating is still uncertain count less.
- **The seed (UTR) is the starting point** and counts like 24 games of evidence, so a new player stays near it and moves
  away as evidence builds. That share is the rating's **reliability** (0 to 1). A rating is *verified* in Triace once the
  player has more than 5 rated courts.
- **Ratings depend on each other** (you are measured against your opponents), so they are solved together over every match
  from every club until they settle. The result does not depend on the order matches were entered; a new match refines it.
  Ratings are worked out as of the latest match, so with no new matches they do not change.
- Courts with an unknown player are skipped and reported, never guessed. Ratings stay between 1.0 and 16.5.
- Parameters are versioned (`PPRC_PARAMS.version`); change them and recompute history, then re-import with
  `node scripts/import-pprc.mjs .local-migration/multiclub.json --database-url <url> --only pprcMaster,pprcClubs --replace --write`
  (it saves a backup of the old `pprcMaster` first and never touches `pprcClubs` or `clubs`).

Triace's own ratings (`league.js` > `playerRatings`) call this same function. Players show **UTR singles / doubles** and
**PPRC singles / doubles** on the tier list, team page and player page; PPRC shows as NR until verified.

## History on a profile
`splitHistory(entries, 10)` returns the latest 10 matches, then everything older grouped by year.
The Triace player page shows the ten and opens a year only when it is clicked.

## Names
Every stored name is written like "Vivekvardhan Reddy Mereddy": single spaces, each part capitalised, initials kept
(`displayName` in `pprc.js`). Matching ignores capitalisation, so "DINKAR  bhardwaj" is the same person.

## Match history
Every history entry names the game it came from: `competition` (KOC, Triace), `seasonLabel`, `stageLabel` (League or
Playoffs), `title` ("KOC · Season 3 · League"), the date, both team names, the partner and the opponents. A profile shows
the latest 10 (`recent`), then older matches by year (`historyYears` lists the years; one year loads only when opened).

## Uploading UTRs (admin → PPRC → "Update UTR from a file")
Upload a CSV or JSON file (`name` or `first name` + `last name`, `singles`, `doubles`; a UTR export works as is). The page
matches each name to a PPRC player, previews what changes (update / new / same / ambiguous / skipped) and saves nothing
until you press Apply. Apply calls the `/api/sync-pprc-utr` endpoint, which stores the new UTRs (with history under
`pprcMaster/utrHistory`), adds new full-name players, and recalculates every rating from the stored matches. Afterwards
press "Refresh linked" so Triace's stored badges update.
The full player list and each profile are public at `/pprc` and `/pprc/<id>`.

## Profile badges
A profile shows the verified seal (more than 5 rated courts, otherwise NR), the club seasons played (KOC S2, KOC S3,
Triace S1) and earned badges: club star (top 3 of verified players in KOC or Triace), top 10, doubles or singles specialist,
5-court streak, unbeaten in singles or doubles, multi-club. Season badges come from `ratings/<id>/seasons`, written by the
migration; until it is re-run they are taken from the latest ten matches. See `packages/pprc/src/pprcBadges.js`.

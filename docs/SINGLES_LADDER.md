# PPRC Player Home and Singles Ladder

Player Home offers TRIACE, Singles Ladder and KOC. PO is reserved. The ladder uses the same React shell and PostgreSQL API as the other formats.

## Routes

| URL | What it is |
| --- | --- |
| `/` → `/home` | Player Home: a card per format. Captain and admin sign-in land here. |
| `/triace` and every earlier TRIACE URL (`/register`, `/tiers`, `/league`, `/team/:id`, `/players`, `/partners`, `/rankings`, `/champions`, `/history`, `/pprc`, `/captain`, `/admin`, `/admin/login`, `/status`) | TRIACE, unchanged, with its own brand and tabs |
| `/ladder` | Standings, your card, your next move |
| `/ladder/matches` | Your active challenges, your history, latest results |
| `/ladder/activity` | Points breakdown, notifications, exemption requests |
| `/ladder/rules` | Rules, written from the season's configuration |
| `/ladder/admin` | Admin dashboard (admins only; enforced on the server). `/ladder/organizer` redirects here |
| `/ladder/2026` | Ladder 2026 as played: champions and playoffs, the four groups with records and results by week. Read-only, built from `scripts/migration/ladder-2026.psv` with names settled by `name-decisions.json`; add new result rows to that file and the page (and the next PPRC refresh) picks them up |
| `/po` | Reserved |
| `/koc/` | Teams, auction sales, scores and standings |

Every format links back to Player Home. Express serves the app shell on direct navigation and refresh.

## Challenges and result animations

On `/ladder`, the Challenge court panel shows your available opponents and explains active limits, busy players,
exemptions and rematch cooldowns. Challenge buttons stay visible but disabled when an opponent is unavailable.
Choose an available opponent, review the matchup, then select **Send challenge**. The server still checks every rule.
Your card shows all active challenges, including ones waiting for an answer.

After a live result is confirmed, both players see the actual points and position changes. When the winner moves up
and the loser moves down, the winner’s token climbs a glowing ladder and the loser’s token slides into a cartoon
snake’s mouth. A win with no position changes shows a trophy instead. The animation ends in about three seconds;
the result remains readable until dismissed. Escape or the close button skips it. Historical results do not replay on
page load, and reduced-motion preferences disable the movement.

The standings also show a **Latest match** strip and WIN/LOSS badges on the two affected rows. **Replay on table**
plays miniature ladder/snake tokens, colored row highlights and the recorded move between positions, while each
player’s actual current rank remains readable. Live results play on the table after the result dialog is dismissed;
spectators see them directly. A replay never changes data, does not move rows if an organizer has since changed the
positions, and respects reduced motion. Refreshing the page keeps the last-match badges but does not autoplay them.

In local demo mode only, a player with no available opponents can use **Try as Demo Player…** to switch to an account
that has a legal challenge available. This does not change the season’s rules or bypass any challenge restrictions.


## Data and access

The browser uses the club API. The ladder document lives in PostgreSQL under the key `traice2_0/ladder`. The server exposes the season index and public results. A signed-in user can see their own identity, requests and notifications. Only administrators can view the full ladder. The rules engine authorizes mutations inside a transaction. See [installation](../README.md) for player provisioning and maintenance scheduling.

## Rules configuration and versioning

`config.js` defines 14 groups (challenge range, top players, win streak, rematches, responding, deadline, match format,
position changes, late results, extensions, points, declines, inactivity, no-shows). `DEFAULT_RULES` are the initial defaults
and are only used when a season is created; an existing season's rules are never replaced by them.

- **Typed and validated**: every field has a type and limits; unknown or missing fields are refused; contradictory
  combinations are refused (for example a streak that unlocks no more than the normal range, a loss worth more than a
  win, a position drop triggered by a decline that is still free, an inactivity period shorter than the response window).
- **Organizers only**, checked on the server; the settings screen shows help for each rule, validates as you type with
  the same function, and previews the before/after table and the Rules-page sentences that will change. A reason is required.
- **Versioned and audited**: each save is `version + 1`, kept in `rulesHistory`, and audited with actor, UTC time,
  reason and before/after values. Two organizers editing at once: the second is refused and asked to reload.
- **Snapshots**: every challenge stores the rules version and values in force when it was sent, and is judged by that
  snapshot until it ends. Completed results keep it. Each ledger line and each penalty records the rules version (a
  penalty also stores the policy values used). A rule change applies to new challenges only; nothing already recorded
  is ever recalculated.
- **Not configurable**: authentication, organizer authorization, ownership checks, audit logging and data-integrity
  checks. They are code, not settings.

### Defaults that needed a decision (all changeable in Rules settings unless noted)

| Question | Default chosen |
| --- | --- |
| "One active challenge": sent, received, or both? | Both count (`challenge.activeLimit` = 1) |
| When is the deadline set? | On acceptance: the next Sunday 23:59 season time, even if that is tomorrow (`deadline.minDays` = 0) |
| What makes a result late? | The time the score was first reported, not when it was confirmed (fixed) |
| Unanswered challenge | Lapses with no penalty (`response.onExpire` = void; can count as a decline or a walkover) |
| "Swap" | The two players exchange positions (`swap.mode`; alternative: winner takes the place, others shift down) |
| Lower-ranked player beats a downward challenge | Keeps position, earns defense + upset bonus (`swap.lowerDefenderWin`) |
| Upset bonus | By positions when the challenge was sent; the swap uses positions at confirmation (fixed) |
| Rematch cooldown | Also after a declined or lapsed challenge (`rematch.afterUnplayed`) |
| Decline and inactivity position drops ("can trigger") | Raised for an organizer to apply or waive (`*.review`; can be automatic). The 2-point deduction is immediate |
| After a decline drop | The decline count starts again (`decline.resetAfterDrop`) |
| Inactivity clock | From the last completed match, joining, season opening, the end of an exemption, or the last inactivity decision |
| No-show | Reported by the player who was there; an organizer decides (`noShow.requireOrganizer`). 0 points; walkover win 3, no bonuses, positions can change |
| Walkover wins | Count towards a win streak (fixed) |
| Frozen season | Players and automatic rules stop; organizers can still settle disputes and adjust. Closed is permanent |
| Voiding a result | Reverses its points with new ledger lines; positions are moved back only by an explicit organizer adjustment (fixed) |

## How the written specification maps to this implementation

Two parts of the specification were implemented differently on purpose. Both are decisions you can reverse; say so and
I will restructure.

**Data paths.** Players use PPRC player IDs. The ladder stores the link between the player and the sign-in account separately from public standings.

| Specified path | Where it is |
| --- | --- |
| `players/{uid}` | `pprcMaster/players/{playerId}` (existing) + `ladder/accounts/{uid} = playerId` |
| `ladder/seasons/{seasonId}` | `ladder/index/seasons/{seasonId}` (name, status, dates) |
| `.../rules` | `ladder/public/{seasonId}/rules` (+ `rulesHistory`) |
| `.../entries/{uid}` | `ladder/public/{seasonId}/players/{playerId}` |
| `.../challenges/{challengeId}` | `ladder/public/{seasonId}/challenges/{id}` |
| `.../matches/{matchId}` | the same challenge record: `result`, `outcome` and its rules snapshot (one record per match, so a result can never detach from its challenge) |
| `.../extensions/{extensionId}` | `ladder/private/{seasonId}/requests/{playerId}/{id}` (`type`, `category`, `until`, `reason`, `status`) |
| `.../disputes/{disputeId}` | the challenge record: `status: disputed`, `review`, then `resolution`; the organizer's reasoning is in the audit log |
| `.../auditLog/{eventId}` | `ladder/audit/{id}` with `seasonId` |
| `.../notifications/{uid}/{id}` | `ladder/private/{seasonId}/notifications/{playerId}/{id}` |

Entry fields: `currentRank` → `rank`, `consecutiveLadderWins` → `streak`, `lastMatchAt` → `lastActiveAt`,
`validDeclineCount` → counted from the declined challenges (so the counting window in the rules always applies),
`updatedAt` → the audit entry of the change; `points`, `utr`, `verified`, `eligible`, `wins`, `losses` as specified.

**Commands.** All thirteen specified commands exist as actions of one callable, `ladderAction`, rather than thirteen
separately deployed functions. Each one authenticates the caller, checks role or ownership, validates the season's
rules, applies the change in one transaction, notifies the players involved and writes an audit entry.

| Specified command | `ladderAction` action |
| --- | --- |
| `createChallenge` | `challenge` |
| `respondToChallenge` | `respond` (accept / decline), `withdraw` |
| `expireChallenges` | `sweep` (hourly `ladderSweep`, and "Run time-based checks now") |
| `submitMatchScore` | `submit` (played, or no-show report) |
| `confirmMatchScore` | `confirm`; `dispute` opens a score dispute |
| `resolveScoreDispute` | `resolve` |
| `approveExtension` | `decideRequest` (approve / deny), `grant` |
| `applyWalkover` | `resolve` with `kind: walkover` or `noShow` |
| `applyInactivityReview` | `decidePenalty` (apply / waive the drop raised by `sweep`) |
| `manualRankAdjustment` | `adjust` (position, points, UTR, eligibility, verification) |
| `freezeSeasonStandings` | `setStatus: frozen` |
| `closeSeason` | `setStatus: closed` |
| `exportSeasonData` | CSV built in the admin's browser from data the rules already let an admin read (standings, players, matches, points, audit log) |

**Verified PPRC Player.** Set by the server when a player is enrolled or refreshed, from `pprcMaster/ratings` (any
match on record in TRIACE, KOC or the Ladder), and switched on when a ladder match is confirmed. An admin can change
it with a reason. Everyone else shows "Unverified".

**Match format.** Best of three, no-ad, tiebreak at 6–6, and a 10-point match tiebreak at one set all. Reported scores
are checked against it (a full third set is refused unless Rules settings allow it).

**Reasons.** Every admin action requires a reason (3 to 500 characters) and writes an audit entry; only the automatic
hourly sweep has none. Extension and exemption requests carry one of: injury, travel, weather, court closure, scheduling.

**Sample season.** `scripts/ladder-dev-fixtures.mjs` builds 16 players and an active season through the real engine,
for the local demo and the emulators only.

## Organizer guide

Season: create (initial defaults or a copy of another season's rules), open, freeze, unfreeze, close; "Run time-based
checks now" (also runs hourly). Players: enroll from the PPRC list, seed positions from UTR (before the first
challenge), refresh names/UTRs/verified from PPRC, move position, adjust points, edit UTR, eligibility, verification,
record activity, grant an exemption, link/unlink a sign-in. Matches: decide a result (played, walkover, no-show), extend a deadline, cancel,
void. Requests: approve/deny exemptions and extensions, apply/waive penalties. Rules settings. Audit. Export
(standings, players, matches, points and the audit log as CSV; UTC times; no player request reasons or account ids).


## Local practice

Run `npm run demo:group-a` for a disposable PostgreSQL database populated with the practice roster. Demo credentials are printed in the terminal. Run `npm run test:browser -- tests/browser/ladder.spec.js` for end-to-end coverage.

### Manual rules coverage in Group A practice

- **Completed results:** expand both practice rounds and replay; compare recorded before/after ranks and points with standings. All six seed results use the real challenge/accept/report/confirm engine.
- **Challenge boundaries:** after finishing or withdrawing a pending challenge, test 3 versus 4 places up without a streak, 5 versus 6 after two wins, and 3 versus 4 places down from the top three. A loss resets the streak. Active limits, exemption and cooldown restrictions still apply.
- **Match workflow:** use the three pending references for accept/decline/withdraw, invalid score rejection, correct score submission, confirmation and disputes. Use separate player browser profiles.
- **Organizer actions:** sign in as a local organizer to test dispute resolution, extensions, exemptions, walkovers/no-shows, position/point adjustments, and season freeze/close. Player accounts must not get organizer access.
- **Timed rules:** response expiry, late matches, repeated declines and inactivity need the corresponding events/time and organizer sweep. They are covered by the engine unit tests; precompleted rounds alone do not prove these paths. Run `npm test` for the full automated rule suite.

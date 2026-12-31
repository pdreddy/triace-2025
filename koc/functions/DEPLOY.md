# Cloud Functions — Blaze deploy & cutover runbook

The functions in `index.js` are written and verified but **dormant**: nothing is
deployed while the `po-bid` project is on the Spark plan, and the client keeps
using its client-side fallbacks. This runbook is the sequence to turn them on.

## What each function does

| Function | Trigger | Purpose (which P0 it closes) |
|---|---|---|
| `revealLineupsOnLock` | RTDB write on `lineupSubmissions/{scheduleId}/{teamId}` | Server-side blind-exchange reveal + mirror safe meta. Already existed. |
| `settlePredictionsOnResult` | RTDB write on `matches/{matchId}` | Pays every user's winning bets server-side (tamper-proof coins award). |
| `placeBet` | Callable (auth) | Spends coins server-side to open a bet — lets `coins` be locked to server-only writes. |
| `reserveAccountIdentity` | Callable (auth) | Atomic email/userId uniqueness (no two signups can take the same one). |
| `changeMyEmail` | Callable (auth) | Real login-email change: updates Firebase Auth + index + record atomically. |
| `adminUnclaimPlayer` | Callable (admin secret) | Full unclaim (server bypass of owner-scoped rules). Already existed. |
| `adminUpdateContact` | Callable (admin secret) | Admin edit of a player's email/phone incl. Auth email. Already existed. |

## Cost safeguards (already in code — verify before deploy)

- Every function is wrapped with `functions.runWith({ maxInstances: 10, memory: '256MB', timeoutSeconds: 60 })` (see `RUNTIME_OPTS` / `fn()` in `index.js`). This caps worst-case concurrency so a bug or spike cannot scale to thousands of instances.
- Set a **Cloud Billing budget alert** (see below) as the outer backstop.

Expected steady-state cost for this league: **~$0/month** — usage sits well inside
the always-free tiers (2M function invocations, 1 GB DB storage, 10 GB/mo download).

## Step 1 — Upgrade to Blaze + budget alert

1. Firebase console → ⚙️ → **Usage and billing** → **Modify plan** → Blaze, attach a billing account.
2. Google Cloud console → **Billing → Budgets & alerts → Create budget**:
   - Scope: project `po-bid`.
   - Amount: e.g. **$5/month**.
   - Alert thresholds: 50% / 90% / 100% → email to the project owner.
3. (Recommended) **Billing → set a hard cap** via a Pub/Sub + function kill-switch, or just rely on the budget email + `maxInstances`.

## Step 2 — Deploy

```bash
# from repo root
cd functions && npm ci && cd ..
npx firebase deploy --only functions --project po-bid
# rules are still the Spark rules at this point — do NOT tighten them yet
```

Verify in the console that all 7 functions deployed and `settlePredictionsOnResult`
+ `revealLineupsOnLock` show a trigger. Tail logs:

```bash
npx firebase functions:log --project po-bid
```

## Step 3 — Client cutover (staged, one concern at a time)

Each item below is safe to ship independently. The server functions are written to
**coexist** with the current client code (bet settlement uses a transactional
open→settled claim on both sides, so coins are paid exactly once even if both run).

### 3a. Bet settlement → server
- Confirm `settlePredictionsOnResult` is paying wins in logs after a score is approved.
- Then remove the client `<PredictionSettler/>` (mounted in `App.js`) and delete the
  `settleOpenPredictions` call sites. Server becomes the sole payer.

### 3b. Bet placement → server (enables locking `coins`)
- Wire `Schedule.js` / `Play.js` "Confirm" to call the `placeBet` callable instead of
  `createPrediction`. Keep the client `increase`/`switch` for now (or add callables later).
- Only after ALL coin *debits* go through functions, tighten the rule:
  ```json
  "players": { "$playerId": { "coins": { ".write": false } } }   // server (admin) bypasses
  "masterPprcUsers": { "$uid": { "coins": { ".write": false } } }
  ```
  ⚠️ Prerequisite: daily bonus, XP level-up rewards, and rewards redemption in
  `EconomyService.js` / `RewardsService.js` must also move to callables first, or
  those client writes will start failing. Migrate them before flipping `coins` to
  read-only for clients.

### 3c. Atomic email uniqueness + email change
- In `SignUp.js`, after `createUserWithEmailAndPassword`, call `reserveAccountIdentity`
  ({ email, userId }); on `already-exists`, delete the just-created auth user and show
  "already in use". This replaces the current advisory `accountIndex` check.
- Add a "Change email" action in `More.js` account settings that calls `changeMyEmail`,
  then prompts re-verification. This replaces the note that real email change needs a server.

### 3d. Block unrevealed opponent lineup reads  ⚠️ needs a prerequisite
Raw pre-reveal lineups live at `lineupSubmissions/{scheduleId}/{teamId}`. To deny
reading the *opponent's* unrevealed lineup, a rule must know which Firebase `auth.uid`
owns a given `teamId` — but captains currently authenticate via a localStorage session
(anonymous in Firebase), so there is **no uid↔team binding** to check against.

Sequence to close this P0:
1. Bind captain login to a Firebase account and store `masterPprcUsers/{uid}/captainTeamId`
   (the captain roster work already captures `isCaptain`; this adds the uid link).
2. Then tighten:
   ```json
   "lineupSubmissions": {
     "$scheduleId": {
       "$teamId": {
         ".read": "auth != null && root.child('masterPprcUsers').child(auth.uid).child('captainTeamId').val() === $teamId || <admin>",
         ".write": "<same as read>"
       }
     }
   }
   ```
   Clients then read only their own raw lineup + the public `lineupSubmissionMeta`
   (safe fields, no names) + `revealedLineups` (written by the server only after both
   sides lock). Until step 1 is done, keep the current `auth != null` read rule.

## Rollback

`npx firebase functions:delete <name> --project po-bid` removes a function; the client
fallbacks still work as long as you have NOT tightened the rules for that concern.
Never tighten a rule before its server path is deployed and verified.

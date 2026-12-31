# KOC Onboarding — Phase 1 (Registration + Master User + Create Player)

This is the first, **additive and non-breaking** slice of the user onboarding /
player-claim system. It introduces real end-user accounts (Firebase Email/Password)
alongside — not replacing — the existing captain/admin login.

## What Phase 1 delivers

- **Registration** (`/signup`) — Full name, email, phone, password, confirm password
  with live validation (email format, strong password, confirm match, duplicate-phone
  warning). Duplicate email is enforced by Firebase Auth itself.
- **Firebase Email/Password auth** as the source of truth for credentials. The
  password is passed only to Firebase Auth and **never written to the database.**
- **Master user record** at `masterPprcUsers/{uid}` with the full schema
  (role `user`, status `active`, `playerId: null`, coins `1000`, xp `0`, level `1`,
  `profileCompleted: false`, timestamps, etc.).
- **First-login onboarding** (`/onboarding`) — "Welcome to KOC" with Create New Player
  (fully implemented) and Claim Existing Player (stubbed — Phase 2).
- **Create Player** — writes `players/{playerId}` (generated id, QR payload, join date,
  initial rating, empty match history + future-ready coins/xp/badges/teamHistory),
  links `masterPprcUsers/{uid}.playerId`, sets `profileCompleted: true`, builds a
  `playerSearchIndex`, and records an audit log — all in one **atomic** write.
- **Duplicate detection** during Create Player (searches the player index by
  name/city/club and surfaces possible matches before creating).
- iOS-style UI: glass cards, segmented control, animated transitions, password-strength
  meter, avatar upload (client-side downscaled), skeletons, light/dark, responsive.

## Coexistence / non-breaking guarantees

- A **separate** `UserAccountContext` tracks the email/password user; the existing
  `AuthContext` (captain/admin/guest) is untouched.
- `ensureAuth()` now waits for the first auth-state resolution and only falls back to
  anonymous sign-in when no user is present, so an email session is never clobbered by
  the guest anonymous flow. `resetToAnonymousAuth()` restores guest DB access on logout.
- New routes (`/signup`, `/onboarding`) and a guest "Create your account" shortcut on
  the More page are purely additive.

## Prerequisites you must complete in Firebase (outside this repo)

1. **Enable the Email/Password provider**: Firebase Console → Authentication → Sign-in
   method → Email/Password → Enable. (Only Anonymous is wired today; without this,
   sign-up fails with `auth/operation-not-allowed`.)
2. **Deploy the security rules** in `database.rules.json` (new nodes:
   `masterPprcUsers`, `players`, `playerSearchIndex`, `playerAliases`, `playerClaims`,
   `claimRequests`, `accountIndex`). Rules scope writes to the owner (`auth.uid`) and
   block users from changing `coins`/`role`/`rating` unless they are admin.

## Data model added (RTDB, outside the season namespace)

```
masterPprcUsers/{uid}      # account record (never contains a password)
players/{playerId}         # claimable/owned player profile
playerClaims/{playerId}    # ownership record
playerAliases/{uid}        # uid → playerId reverse lookup
playerSearchIndex/{token}/{playerId}   # fast search / duplicate detection
claimRequests/{requestId}  # (Phase 2) admin-approval queue
accountIndex/phone/{key}   # duplicate-phone existence index
```

## Phase 2 — Claim Existing Player (delivered)

- Onboarding "Claim Existing Player" step searches the **existing league rosters**
  live (`searchRosterPlayers` over loaded teams + matches — no migration), showing
  name, team, rating, and computed W/L record.
- Claiming submits `claimRequests/{requestId}` (status `pending`) and shows a pending
  status panel. This is the spec's admin-approval fallback.
- **OTP note:** phone OTP needs Firebase **Phone Auth** (SMS + reCAPTCHA); email has no
  native OTP. Until Phone Auth is enabled, all claims go through admin approval. The UI
  states this explicitly.
- On approval the claimant's own client finalizes the `masterPprcUsers/{uid}.playerId`
  link (owner-scoped write) via `reconcileApprovedClaim` — so admins never need owner
  credentials.

## Phase 3 — Public Player Profile (delivered)

- `/players?id=<playerId>` renders `PublicPlayerProfile` (the existing roster-name
  profile at `/players?p=` is unchanged — the route branches on `id`).
- Shows avatar, name, rating, matches/wins/losses/win%, win bar, QR code, achievements,
  team history, coins (owner-only), verified/locked badges, join date, and pulls the
  **live record** from the linked league identity when available. Skeleton while loading.

## Phase 4 — Admin Tools (delivered)

- `/admin/claims` (protected, ADMIN/SUPER_ADMIN) — review claim requests with
  Pending/Approved/Rejected/All tabs; **Approve** creates the owned `players/{playerId}`
  and marks the request approved; **Reject** records a reason. Player controls: lock /
  unlock and merge. Every action writes to the existing audit log.
- Admin metadata (lock/merge) lives under `playerAdmin/{playerId}` (an `auth != null`
  node) so it follows the same client-trusted model as the rest of the app without
  requiring owner credentials. A "Player Claims" shortcut was added to the admin section
  of the More page.

## Phase 5 — Gamification core (delivered)

A `/play` hub ("Your Arena") for signed-in members, built on a shared economy:

- **Wallet** — `EconomyService` mutates `masterPprcUsers/{uid}.coins` atomically
  (`runTransaction`) with an append-only ledger at `walletTransactions/{uid}`.
  `spendCoins` refuses to go negative.
- **XP / levels / badges** — `awardXp` recomputes level from an XP curve and pays a
  level-up coin bonus; `awardBadge` writes `masterPprcUsers/{uid}/badges`.
- **Daily check-in** — once/day: +50 coins, +10 XP (tracked via `lastBonusAt`).
- **Rewards store** — `RewardsService` + catalog; `redeemReward` spends coins then
  applies the effect (XP boost, badge, mystery-box payout) and logs to
  `rewardRedemptions/{uid}`.
- **Predictions** — `PredictionService`: stake coins on a team head-to-head
  (`predictions/{uid}`), auto-settled 2× + XP when a decided result appears in
  `matches` (winner computed from line results).
- Account banner on More links to **Play & rewards**.

**Integrity caveat:** with no trusted server, coin/XP mutations run client-side under
the app's existing `auth != null` trust model (the `coins` write-lock was relaxed to
allow the owner economy). Balances are atomic and fully ledgered, but true anti-cheat
requires moving these mutations to **Cloud Functions** (below). New owner-scoped rule
nodes: `walletTransactions`, `rewardRedemptions`, `predictions`.

## Phase 6 — Notifications + Friends (delivered)

- **Entry/guest:** the member Sign Up page now offers "Continue as guest" and a
  Captain/Admin login link; the Login page links to "Create a member account".
- **Notifications** (`/notifications`) — `NotificationService` writes to
  `notifications/{uid}` (writable by any authed user so friend requests etc. can
  notify a target; readable by the owner). Mark-one / mark-all read; unread badge
  on the More account banner.
- **Friends** (`/friends`) — `FriendService`: search members via the public
  `players` index, send/accept/decline requests (`friendRequests/{uid}`), friends
  list (`friends/{uid}`, written both sides on accept), remove. Accepting notifies
  the requester. New rule nodes: `notifications`, `friends`, `friendRequests`.

## Phase 7 — Messaging, Team Invites, Tournaments, Fantasy, Sponsors (delivered)

Completes the "future-ready" module list:

- **Messaging** (`/messages`) — 1:1 chat with deterministic `messages/{threadId}`,
  conversation list (`messageThreads/{uid}`), unread markers, recipient notification.
  "Message" button on the Friends list deep-links `/messages?to=<uid>`.
- **Team Invitations** — captains/admins send from the admin page
  (`teamInvitations/{uid}`); members accept/decline in a Friends section
  (`teamMemberships/{teamId}`), with a notification on send.
- **Tournaments** (`/tournaments`) — admins create events and generate a
  single-elimination bracket; members join/leave; entrants + bracket render.
- **Fantasy** (`/fantasy`) — draft up to 5 league players; leaderboard scored by
  the picks' real wins from `matches` (`fantasyTeams/{uid}`).
- **Sponsors** (`/sponsors`) — public partner page grouped by tier; admins add/remove.
- More: account banner links to Messages/Fantasy; public shortcuts add
  Tournaments + Sponsors. New rule nodes: `messages`, `messageThreads`,
  `tournaments`, `fantasyTeams`, `sponsors`, `teamInvitations`, `teamMemberships`.

All modules run under the app's client-trusted `auth != null` model (same hardening
caveat: Cloud Functions for server-verified writes).

## Returning-player onboarding + master UTR (delivered)

- Onboarding now opens with **"Have you played KOC before?"** — **Yes (Season 3+)**
  goes straight to Claim (inherit existing player + history + roster UTR); **No**
  goes to Create.
- Create leads with a prominent **Singles UTR / Doubles UTR** seed-rating block
  (**Singles UTR required**), described as the master rating for future tournaments.
- These UTRs are stored on the player and **synced to `ratingsMaster/{normalizedName}`**
  (canonical, name-keyed), plus `masterPprcUsers/{uid}.seedRating`. Claims sync the
  roster UTR the same way.
- **Tournaments seed by UTR**: participants carry `seedRating`; the single-elim
  bracket is seeded highest-UTR-first, and entrant chips show the seed rating.
- New rule node: `ratingsMaster`.

## App is now auth-gated (delivered)

- `AuthGate` in `App.js` requires **register or claim/sign-in** (member account) —
  or a captain/admin session — before **any** feature route renders. Only `/login`,
  `/signup`, `/onboarding` are public; everything else redirects unauthenticated
  visitors to `/signup`. Chrome (header/bottom-nav) is hidden on the auth pages.
- Guest browsing was removed ("Continue as guest" links dropped). Returning
  players see clear guidance on `/signup`: create an account (or sign in), then
  claim their existing player on the onboarding step.
- Combined with `OnboardingGate`, a signed-in member with no player is forced to
  onboarding (claim/create) before seeing features — i.e. **everyone claims or
  registers first**.

> **If claim/sign-up "doesn't work" live, it's the Firebase prerequisite:** the
> Email/Password provider must be enabled in the Firebase Console, or every
> sign-up/sign-in throws `auth/operation-not-allowed` and the claim step is never
> reached. Deploy `database.rules.json` too.

## Self-service claim (delivered)

Claim is now a direct, self-service flow (no admin-approval round-trip for the
normal path):

1. Returning player **searches their name** against the KOC rosters.
2. Taps **"This is me"** to **pull** that record.
3. Lands on a **prefilled "Confirm your profile"** step (name + Singles/Doubles UTR
   from the roster, everything editable) and **saves** — which creates the
   account-owned `players/{playerId}` linked to the roster identity
   (`linkedRoster`, `claimStatus: 'claimed'`, `verified: true`), syncs master
   ratings, and lands them on their new profile.
- **One claim per identity:** `claimedRosters/{name}` (client guard + rule
  `!data.exists() || data.uid === auth.uid`) blocks a second person claiming the
  same player; they're told to contact an admin.
- The admin `claimRequests` review tools remain as an override/fallback path.

## Hardening / future work

- Server-verified admin (Firebase custom claims or Cloud Functions) to replace the
  client-trusted admin writes; real phone OTP via Phone Auth; ownership transfer and full
  historical-record migration on merge.
- **Future modules** (schema already leaves room): coins/wallet, predictions, rewards,
  achievements, XP/levels/badges, friends, messaging, notifications, tournaments.

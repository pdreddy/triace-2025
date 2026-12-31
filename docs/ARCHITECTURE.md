# Architecture: reusable units

The project is one repo made of **packages** that other apps can import, plus the **apps** that assemble them.
Today only the first package is split out; the rest follow one at a time, each as its own small, tested change.

```
packages/
  pprc/        @pprc/core      DONE   rating engine, names, rankings, badges, migration and UTR-sync logic
  ladder/      @ladder/core    DONE   ladder rules and engine, Ladder 2026 results reader, player-login helpers
  ui/          @traice/ui      DONE   icons and the generic pieces (Message, Field, Stat, EmptyState, VerifiedSeal)
  ladder-web/  @ladder/web     DONE   the ladder screens and their data hooks (mounted through a host contract)
  traice/      @traice/core    DONE   TRAICE logic: registration, tiers, league, scoring, calendar, early bird, partners, captain logins
src/           the web app (Vite + React): the TRAICE pages and components, the Firebase/demo services, the app shell
functions/     the Firebase backend: functions/index.js assembles the callables;
               functions/lib keeps the platform plumbing: paths (database root), rules (rules generator), admins, adminAccess
```

## @pprc/core (`packages/pprc`)
Pure JavaScript: no React, no Firebase, no file access. Anything can import it: the website, Cloud Functions, a script,
or another project such as KOC.

```js
import { computePprc } from '@pprc/core/pprc.js';
import { rankPlayers } from '@pprc/core/rankings.js';
import { makeResolver } from '@pprc/core/nameResolver.js';   // makeResolver(playerList, nameDecisions)
```

Modules: `pprc` (ratings), `nameResolver`, `rankings`, `pprcBadges`, `pprcProfile`, `pprcSync` (UTR uploads),
`pprcMigrate` and `pprcImport` (building and loading the shared database), `constants`.
The package imports nothing from the Triace code. Data stays outside it and is passed in: the name decisions
(`scripts/migration/name-decisions.json`) are an argument, not a hidden file read.

Reusing it in another repo (for example KOC): copy or link `packages/pprc`, or add it as a workspace package, and import
the same paths. Its tests are in `tests/unit/pprc*.test.js`, `rankings.test.js` and `nameResolver.test.js`.

## @ladder/core (`packages/ladder`)
The Singles Ladder policy: `config` (rules and their validation), `engine` (`applyLadder`: every challenge, result, position and
point change, with the server deciding the time and the names), `time`, `results` (reads the Ladder 2026 results table into
seasons) and `playerAccount`. It depends only on `@pprc/core`. A rule refusal is its own `ValidationError` (`errors.js`);
the backend and the demo server recognise it by name. The `ladderAction` callable that wraps it in a transaction is still in
`functions/index.js`, which assembles the callables.

## @traice/ui (`packages/ui`)
The icon set and the generic presentational pieces: `Icon`, `Message`, `Field`, `Stat`, `EmptyState`, `VerifiedSeal`.
No data, routing or Firebase. `src/components/UI.jsx` and `Icons.jsx` re-export them so existing imports keep working;
the ladder and home screens import `@traice/ui` directly. The Triace-specific pieces (`TeamCard`, `UtrMeter`, `PprcBadge`,
`tierTone`) stay in the app.
Known limit: these components use class names (`.message`, `.field`, `.stat`, `.empty-state`) from the app stylesheet
`src/styles/app.css`, and its design tokens. Another project needs that stylesheet too, until those rules and the tokens
are moved into the package.

## @traice/core (`packages/traice`)
The TRAICE tournament logic, as pure JavaScript: `tournament` (registration, UTR rules, tier placement and capacity, public and
private records), `league` (groups, fixtures, results, standings, playoffs, challenges, season archive), `scoring`, `leagueGroups`,
`calendar`, `earlyBird`, `partners` (partner board), `registerFlow` and `captainLogin`/`captainAccount` (captain logins),
`legacy` (Season 1 import checks), `backupText` and `demoSeed`. It depends only on `@pprc/core`.
`@traice/core` is the backend logic: `functions/index.js` calls it from the callables, and the web app imports the same code
for previews and validation.

## @ladder/web (`packages/ladder-web`)
The ladder screens: standings, matches, activity, rules, organizer, Ladder 2026, plus `LadderContext` (the data hooks) and
`selectors` (pure view logic). It imports no app code. Everything it needs arrives through one **host contract**
(`src/host.jsx`), which the app builds in `src/features/AppLadderHost.jsx`:

| host key | what it is |
| --- | --- |
| `service` | the data service: `subscribeLadder(path, onValue, onError)`, `ladderAction(payload)`, `loading`, `setupError`, `ladderDemo?` |
| `user` | the signed-in person: `{ uid, anonymous, admin }` or null |
| `practice` | the local Group A practice description (demo only) |
| `PprcLookup` | a component to find a PPRC player: `{ query, linked, onPick, onUnlink }` |
| `ladder2026` | `{ results, decisions }`: the Ladder 2026 table (text) and the name decisions |

Mounting it elsewhere means writing a host like `AppLadderHost`, serving the paths the screens link to (`/ladder/*`, `/home`,
`/player-login`, `/admin/login`, `/pprc/<id>`), and including the ladder rules of `src/styles/app.css`.
`tests/unit/ladderHost.test.js` fails if a screen asks the host for something the app does not provide, if the routes lose
their host, or if a screen imports app code.

## What is left in the app, and what comes next
The TRAICE **screens** (`src/pages`, the league/admin/team components, `src/hooks`, `src/services`) are still the app itself.
Splitting them out needs the data layer (the Firebase and demo services and the `useTournament` context) to become its own
package first, the same way the ladder screens received it through a host. The ladder and PPRC pages already sit on top of it.

## Rules the packages follow (checked by `tests/unit/packages.test.js`)
A package imports only itself, Node built-ins and the packages it lists under `dependencies`, never `src/`, `functions/`,
`scripts/` or a relative path out of its own folder. Data it needs (such as the name decisions) is passed in as an argument.

## How the backend is deployed now
Firebase uploads only the `functions/` folder, so code in `packages/` cannot be reached from it directly.
`scripts/build-functions.mjs` bundles `functions/index.js` together with the packages into `functions/dist/index.js`
(`firebase-admin` and `firebase-functions` stay external). `firebase.json` runs it before every deploy and
`functions/package.json` points `main` at the bundle. `npm run emulators` and `npm run test:rules` build it first.
`functions/dist/` is generated and not committed. `tests/unit/functionsBundle.test.js` fails if the bundle stops
exporting a callable or leaves a package import unresolved.

The deploy planner (`scripts/plan-deploy.mjs`) treats a change under `packages/` as a change to both the functions and the site.

## Adding the next package
1. `git mv` the logic into `packages/<name>/src/`, add a `package.json` like `packages/pprc/package.json`.
2. Rewrite imports to `@<scope>/<name>/<file>.js`; keep the package free of imports from the apps.
3. `npm install` (links the workspace), `npm test`, `npm run build`.
4. Move its tests with it.

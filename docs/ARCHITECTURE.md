# Architecture: reusable units

The project is one repo made of **packages** that other apps can import, plus the **apps** that assemble them.
Today only the first package is split out; the rest follow one at a time, each as its own small, tested change.

```
packages/
  pprc/        @pprc/core      DONE   rating engine, names, rankings, badges, migration and UTR-sync logic
  ladder/      @ladder/core    DONE   ladder rules and engine, Ladder 2026 results reader, player-login helpers
                               (screens in src/features/ladder move in after the ui package: they use 20 shared imports)
  ui/          (next)                 shared components, icons and styles
  triace/      (later)                league, tiers, scoring, registration, partners
src/           the web app (Vite + React): pages and the Firebase/demo services
functions/     the Firebase backend: functions/index.js assembles the callables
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

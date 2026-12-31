# CLAUDE.md

Guidelines for every coding task in this repo (from https://github.com/multica-ai/andrej-karpathy-skills, MIT). They bias toward
caution over speed; for trivial tasks use judgment.

## 1. Think before coding
- State assumptions explicitly. If uncertain, ask. If several interpretations exist, present them; do not pick silently.
- If a simpler approach exists, say so and push back when warranted. If something is unclear, stop and name what is confusing.

## 2. Simplicity first
- Minimum code that solves the problem. No features, abstractions, configurability or error handling nobody asked for.
- If 200 lines could be 50, rewrite it.

## 3. Surgical changes
- Touch only what the task needs. Do not refactor or reformat adjacent code; match the existing style.
- Mention unrelated dead code, do not delete it. Remove only the imports and functions your own change made unused.
- Every changed line should trace to the request.

## 4. Goal-driven execution
- Turn the task into a verifiable goal: "fix the bug" means a test that reproduces it, then make it pass.
- For multi-step work, state a short plan with a check for each step, and loop until the checks pass.

## This project
- Web tooling needs Node 24.12+ (below 25); the Supabase Edge Function runs on Deno (bundled by `scripts/build-edge.mjs`). Unit tests: `npm test`; build: `npm run build`.
- One command to deploy: `bash ship.sh` (`--dry-run` first): tests, build, then the Supabase Edge Function.
- Code is split into packages under `packages/` (see `docs/ARCHITECTURE.md`): `@pprc/core` (PPRC engine), `@traice/core` (TRAICE tournament logic), `@ladder/core` (ladder engine), `@traice/ui` (shared icons and generic components) and `@ladder/web` (ladder screens; the app supplies their data through `src/features/AppLadderHost.jsx`). A package may import only itself and its declared dependencies. The backend (`supabase/functions/_shared`) is bundled by `scripts/build-edge.mjs` before every deploy; do not import `packages/` there by relative path.
- Brand: the PPRC logo (Prosper Premier Racquet Club: gold crown, crossed racket and paddle, PPRC, laurels) is the brand of every PPRC page. Original: `docs/brand/pprc-logo.png`; web copies `public/pprc-logo.webp` (full, with the club name: Player Home) and `public/pprc-mark.webp` (emblem only: the header badge on every non-TRAICE page). Use these for any logo or icon on a PPRC page; do not redraw or recolour them. The browser tab, home-screen and installed-app icons (`public/icon-*.png`) are the PPRC emblem too (how they were made: `docs/brand/README.md`). TRAICE pages keep the TRAICE logo (`public/traice-tennis.webp`).
- Database: `docs/POSTGRES.md`; `bash migrate-postgres.sh --dry-run`. Schema `db/postgres/schema.sql`, code `scripts/postgres/` (one-time import from the old Firebase exports).
- TRIACE, the ladder and PPRC run only on Supabase (no Firebase code left in them): plan, setup and phases in `docs/SUPABASE_APP.md`; shared state helper `@pprc/state`. Only KOC (`koc/`, mounted at `/koc/`) still uses Firebase until its own migration.
- Shared Firebase project `multiclub-890ea`: never read, write or expose `clubs/koc` (live KOC data). PPRC data lives under
  `pprcMaster` and `pprcClubs`.
- Look: one stylesheet (`src/styles/app.css`) with day (white, court blue) and night (navy, tennis-ball lime) themes via `light-dark()` tokens, Archivo type (`public/fonts/`), and the TriAce 2026 court artwork (`src/components/Court.jsx`) on the TRIACE home (`/triace`; the rules cards moved to `/rules`). Never hard-code a colour: use the tokens (`--text`, `--strong`, `--lime` accent, `--surface`, ...). The header stays court blue in both themes. Choice kept in `localStorage` key `triace-theme`.
- Name spellings are settled in `scripts/migration/name-decisions.json`; results and UTRs in `scripts/migration/`.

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
- Use Node 24.12 or later in the 24.x series. Run `npm test`, `npm run build` and `npm run check:pwa`.
- The active app serves React and its API from `server/start.js` using PostgreSQL. See `README.md`, `docs/ARCHITECTURE.md` and `docs/POSTGRES.md` for setup and migration.
- `packages/` holds the shared PPRC rating, tournament, ladder and UI rules. Keep packages independent of the application and list their dependencies explicitly.
- `triace/` contains the 2026 season screens and rules. Its server adapter uses the shared PostgreSQL database and checks the signed-in role on every write.
- The Supabase Edge Function sources are retained from the merged source branch. The active Node app does not use them.
- The PPRC logos and app icons live in `public/`. The TRIACE 2026 art is in `public/triace-logo.png` and `triace/web/components/Court.jsx`.

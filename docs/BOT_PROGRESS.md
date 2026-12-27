# Bot implementation handoff

## Current checkpoint

- Branch: `feature/human-like-bots` (created from `main` at `561dadb`).
- Milestone: Phase 1c information-isolated basic bot brain is implemented. Decision scheduling is not yet active.
- Plan: `docs/BOT_IMPLEMENTATION_PLAN.md`.
- State: existing human-only games remain runnable. A host can add/remove bot seats through Socket.IO commands, and a table with one human plus five bot seats can be dealt. Bot decisions now exist as a tested pure module, but the server does not schedule them yet. The next action is to commit this brain checkpoint, then connect it through cancellable timers.

## Architecture decisions

- Bot decision modules receive only `snapshot(state, botSeatId)` and current public `game:announcement` events. The server adapter is the only layer allowed to touch authoritative `RoomState` and call engine actions.
- Each bot has its own memory/controller. No teammate memory sharing, no hidden owner mapping, no replay from internal history.
- Bot seats are explicit lobby occupants, not fake Socket.IO connections. They have no seat credential. Existing human auth remains unchanged.
- Both humans and bots will use one validated command dispatcher. Production stays on the existing single Node process and in-memory rooms.
- Keep the previous no-table-history rule. A bot may remember what it personally observed, but no player or bot receives a persistent public request log.

## Repository findings

- Engine: `src/shared/engine.js`; pure transitions clone state and validate asks, Fish/No Fish, 6-second grace, inheritance, forced endgame, and five-point win.
- Projection: `src/server/projection.js`; hand is private per seat and snapshot has no history. `resolved` only contains public scoring metadata.
- Transport: `src/server/index.js`; rooms, token hashes, command switch, revisioned snapshots, short public announcements, server grace timer, and idle cleanup.
- UI: `src/client/main.jsx` and `style.css`; lobby currently requires six connected human seats. Bot lobby controls are a later phase.
- Tests: `tests/engine.test.js`, `tests/integration.test.js`, and `tests/e2e/game.spec.js`.

## Completed work

- Inspected engine, server, projection, lobby, tests, and Render deployment config.
- Created the dedicated feature branch and this Phase 0 documentation.
- Phase 0 docs committed as `0d8be87`.
- Phase 1a: `isBot` seat field, host-only `addBot`/`removeBot` engine actions and server commands, bot seat registry, shuffle remapping, private human credential separation, public bot labels in the projection, and tests for bot occupancy/start/rematch/shuffle.
- Phase 1a committed as `afdb30a`.
- Phase 1b: extracted the existing engine command switch into server `applyAction(room, seatId, command, actorSocket)` so human and future bot actions use the same validation/publication path. `setState` now has an action serial independent of socket reconnect revisions and emits live announcements before the future bot reconciliation hook.
- Phase 1b committed as `a237c21` and pushed to the dedicated remote feature branch.
- Phase 1c: added `src/server/bots/config.js` with five documented preset parameter shapes and seeded RNG; added a pure `brain.js` that receives only a per-seat projection and public announcements. Basic decisions cover valid requests, speculative Fish/No Fish, counters, exact six-card guessed mappings, inheritance, and forced declarations. Each brain has independent observed-request count. Four targeted tests guard the information boundary and action shapes.

## Remaining work, in order

1. Commit Phase 1c brain and this progress update.
2. Integrate brains into the room bot registry; deliver only live public announcements to `observe` and only `snapshot(state, seatId)` to `decide`.
3. Implement cancellable scheduling through shared `applyAction`, with action-serial/game/claim guards and test delay injection. Test mixed and accelerated complete games.
4. Continue Phases 2–5 from the plan. Do not merge to `main` while incomplete.

## Tests and known risks

- Baseline on this branch: `npm test` passed 19/19 tests; `npm run build` passed (Vite 6.4.6). No source files have changed.
- Phase 1a: `npm test` passed 22/22 tests; `npm run build` passed. No browser test was run because bot lobby controls are not visible yet.
- Phase 1b: `npm test` passed 22/22 tests after the command dispatch refactor. Build/browser tests not rerun for this server-only change.
- Phase 1c: `npm test` passed 26/26 tests. No production UI changes yet.
- Current internal `RoomState.history` is required by the existing shuffle mapping and server announcements. It must not be passed to bots or public snapshots.
- Bots currently occupy seats but do not make decisions; bot games started through commands will pause on the first bot turn. This is expected until Phase 1b and must not reach `main`.
- A bot that only asks can deadlock an all-bot game; Phase 1 needs a declaration fallback and forced-endgame handling.
- Timer scheduling must account for server-owned No Fish grace expiry and must not dispatch commands from stale game revisions.

## Exact next action for a fresh session

Run `git status --short` and `git branch --show-current`; read this file and `docs/BOT_IMPLEMENTATION_PLAN.md`. Confirm Phase 1c is committed. Integrate `createBotBrain` with room bot registration and a cancellable scheduler using `applyAction`. Pass only the per-seat `snapshot` and live public announcements into the brain. Add mixed/full-game tests and stale-timer checks. Update this file and checkpoint after each working milestone. Do not work on `main` or deploy yet.

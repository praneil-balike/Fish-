# Bot implementation handoff

## Current checkpoint

- Branch: `feature/human-like-bots` (created from `main` at `561dadb`).
- Milestone: Phase 2a independent, imperfect request memory is implemented and tested. Belief/strategy and player-facing controls remain unfinished.
- Plan: `docs/BOT_IMPLEMENTATION_PLAN.md`.
- State: existing human-only games remain runnable. A host can add/remove bot seats through Socket.IO commands; basic bots act automatically. Each bot now independently notices, forgets, reinforces, and purges public request memories, but decisions do not yet use those memories. Lobby bot controls are absent. **User reported 3% usage remaining; stop after committing/pushing this checkpoint.**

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
- Phase 1c committed as `d8b0599`.
- Phase 1d: added `controller.js` with one timer per bot, cancellation on accepted actions, and game/serial/phase/claim/room guards. `setState` delivers live public announcements to each bot before scheduling. Bot decisions use only `snapshot(state, seatId)` and dispatch ordinary commands through `applyAction`. Controllers remap with team shuffle and clear on bot removal, room expiry, and server close. Added accelerated all-bot simulations (four seeds) and live mixed-room/stale-timer integration tests.
- Phase 1d committed as `9216fe2` and pushed to `origin/feature/human-like-bots`.
- Phase 2a: `memory.js` stores only allowlisted observed public asks, applies conditional per-request survival (giving the requested exponential half-life), uses attention/retention modifiers, reinforces repeats, bounds memory, and purges resolved sets. A forgotten observation cannot reappear without a new event. `brain.observe` now owns this memory; the server gives it only the live announcement and that bot's private projection. Four memory tests added.

## Remaining work, in order

1. Build Phase 2 belief tracking using only `brain.recall()` and the private snapshot; account for later transfers before inferring current owners. Add deterministic tests.
2. Add a full mixed human/bot game integration test, room deletion/rematch timer tests, and direct six-second bot counter timing test; fix any gaps. Validate bot configuration at add time.
3. Continue Phase 3 strategy, Phase 4 lobby controls, and Phase 5 benchmarks/release gate. Do not merge to `main` while incomplete.

## Tests and known risks

- Baseline on this branch: `npm test` passed 19/19 tests; `npm run build` passed (Vite 6.4.6). No source files have changed.
- Phase 1a: `npm test` passed 22/22 tests; `npm run build` passed. No browser test was run because bot lobby controls are not visible yet.
- Phase 1b: `npm test` passed 22/22 tests after the command dispatch refactor. Build/browser tests not rerun for this server-only change.
- Phase 1c: `npm test` passed 26/26 tests. No production UI changes yet.
- Phase 1d: `npm test` passed 29/29 tests; `npm run build` passed; `git diff --check` passed. Browser test not rerun because the UI has no bot controls yet and the existing human flow is untouched.
- Phase 2a: `npm test` passed 33/33 tests; `npm run build` passed; `git diff --check` passed. No browser test was run for the server-only memory change.
- Current internal `RoomState.history` is required by the existing shuffle mapping and server announcements. It must not be passed to bots or public snapshots.
- The Phase 1 brain now has imperfect memory, but decisions do not use it; belief/deduction and strategy are absent. It still guesses many declarations. Preset timing/awareness vary, but difficulty is not calibrated or genuinely strategic. This must not reach `main` until Phases 2–5.
- Host-only bot add/remove is exposed as a Socket.IO command for tests, not in the lobby UI. Live room tests cover a bot turn and timer cancellation; accelerated complete games currently use a headless pure-engine harness. Full mixed-game lifecycle and Render performance remain untested.
- `room.botOptions = { delayMs, seed }` is an internal in-memory test injection only; there is no production HTTP or socket route for it. `room.botErrors` is bounded to 20 diagnostics and never projected to clients.
- A bot that only asks can deadlock an all-bot game; Phase 1 needs a declaration fallback and forced-endgame handling.
- Timer scheduling must account for server-owned No Fish grace expiry and must not dispatch commands from stale game revisions.

## Exact next action for a fresh session

Run `git status --short` and `git branch --show-current`; read this file and `docs/BOT_IMPLEMENTATION_PLAN.md`. Confirm the Phase 2a memory checkpoint is committed and pushed on `feature/human-like-bots`. Next implement `src/server/bots/belief.js` using only `brain.recall()` plus the bot's own snapshot; handle later transfers and failed-request elimination before adding probability estimates. Add deterministic tests, update this file, and commit a checkpoint. Do not work on `main` or deploy yet.

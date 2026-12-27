# Bot implementation handoff

## Current checkpoint

- Branch: `feature/human-like-bots` (created from `main` at `561dadb`).
- Milestone: Phase 2b limited ownership belief is implemented and used for declaration mappings. Strategic request scoring and player-facing controls remain unfinished.
- Plan: `docs/BOT_IMPLEMENTATION_PLAN.md`.
- State: existing human-only games remain runnable. A host can add/remove bot seats through Socket.IO commands; basic bots act automatically. Each bot independently notices, forgets, reinforces, and purges public request memories. Belief estimates from those memories now guide exact-owner guesses. Lobby bot controls are absent.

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
- Phase 2a committed as `c512c39` and pushed to `origin/feature/human-like-bots`.
- Phase 2b: `belief.js` estimates current card owners from surviving observations, the bot's exact hand, public counts, and bounded deduction passes. Recent transfers and failed asks can be exact; older evidence is softened for imperfect bots. Expert can retain direct transfers when observation and memory are perfect. Legal asks create set-participation evidence without naming another card. Lightweight hand-size capacity propagation and proportional scaling are bounded. Declaration mappings now use these beliefs, with preset uncertainty. Six targeted tests added.

## Remaining work, in order

1. Add Phase 3 strategic request scoring with stable softmax, random move chance, and a conservative six-card declaration confidence estimate. Keep all parameters in `config.js` and test that Normal remains fallible.
2. Add full mixed human/bot game integration, room deletion/rematch timer, and direct six-second bot counter timing tests. Validate bot configuration at add time.
3. Implement Phase 4 lobby controls and Phase 5 benchmarks/release gate. Do not merge to `main` while incomplete.

## Tests and known risks

- Baseline on this branch: `npm test` passed 19/19 tests; `npm run build` passed (Vite 6.4.6). No source files have changed.
- Phase 1a: `npm test` passed 22/22 tests; `npm run build` passed. No browser test was run because bot lobby controls are not visible yet.
- Phase 1b: `npm test` passed 22/22 tests after the command dispatch refactor. Build/browser tests not rerun for this server-only change.
- Phase 1c: `npm test` passed 26/26 tests. No production UI changes yet.
- Phase 1d: `npm test` passed 29/29 tests; `npm run build` passed; `git diff --check` passed. Browser test not rerun because the UI has no bot controls yet and the existing human flow is untouched.
- Phase 2a: `npm test` passed 33/33 tests; `npm run build` passed; `git diff --check` passed. No browser test was run for the server-only memory change.
- Phase 2b: `npm test` passed 39/39 tests; `npm run build` passed; `git diff --check` passed. Browser test not rerun; no UI changed.
- Current internal `RoomState.history` is required by the existing shuffle mapping and server announcements. It must not be passed to bots or public snapshots.
- The brain uses imperfect memory for ownership mappings, but request choice and declaration timing remain mostly random. Declaration confidence, strategic weights, and calibration are absent. This must not reach `main` until Phases 3–5.
- Host-only bot add/remove is exposed as a Socket.IO command for tests, not in the lobby UI. Live room tests cover a bot turn and timer cancellation; accelerated complete games currently use a headless pure-engine harness. Full mixed-game lifecycle and Render performance remain untested.
- `room.botOptions = { delayMs, seed }` is an internal in-memory test injection only; there is no production HTTP or socket route for it. `room.botErrors` is bounded to 20 diagnostics and never projected to clients.
- Basic bots already have a declaration fallback and forced-endgame handling, but full mixed-game lifecycle and performance are not yet validated.
- The belief model uses bounded marginal probabilities; it must not be treated as an independent six-card joint probability when implementing declaration confidence.

## Exact next action for a fresh session

Run `git status --short` and `git branch --show-current`; read this file and `docs/BOT_IMPLEMENTATION_PLAN.md`. Confirm the Phase 2b belief checkpoint is committed and pushed on `feature/human-like-bots`. Next implement `src/server/bots/strategy.js` with configurable request scoring, numerically stable softmax, and conservative complete-assignment confidence, then integrate it into `brain.js`. Add deterministic tests, update this file, and commit. Do not work on `main` or deploy yet.

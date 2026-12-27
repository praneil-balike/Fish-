# Bot implementation handoff

## Current checkpoint

- Branch: `feature/human-like-bots` (created from `main` at `561dadb`).
- Milestone: Phase 0 planning. No bot implementation has been written yet.
- Plan: `docs/BOT_IMPLEMENTATION_PLAN.md`.
- State: the existing app is unchanged and runnable. The next action is to commit these two planning documents, then begin Phase 1 with bot seat occupancy and an information-isolated bot interface.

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

## Remaining work, in order

1. Commit Phase 0 documents before any implementation code.
2. Add explicit bot seats and host-only lobby add/remove actions. Preserve seat choice, team shuffle, rematch, and credential semantics.
3. Introduce shared command dispatch and private bot view/decision boundary.
4. Implement basic legal bot actions, cancellable scheduling, and accelerated full-game tests; checkpoint after each meaningful step.
5. Continue Phases 2–5 from the plan. Do not merge to `main` while incomplete.

## Tests and known risks

- Baseline on this branch: `npm test` passed 19/19 tests; `npm run build` passed (Vite 6.4.6). No source files have changed.
- Current internal `RoomState.history` is required by the existing shuffle mapping and server announcements. It must not be passed to bots or public snapshots.
- A bot that only asks can deadlock an all-bot game; Phase 1 needs a declaration fallback and forced-endgame handling.
- Timer scheduling must account for server-owned No Fish grace expiry and must not dispatch commands from stale game revisions.

## Exact next action for a fresh session

Run `git status --short` and `git branch --show-current`; read this file and `docs/BOT_IMPLEMENTATION_PLAN.md`. Confirm Phase 0 docs are committed. Then implement the Phase 1 bot-seat infrastructure with tests, update this file, and commit a runnable checkpoint. Do not work on `main` or deploy yet.

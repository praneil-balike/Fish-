# Bot implementation handoff

## Follow-up: readable asks and table motion

- Branch: `feature/readable-asks`, created from `main` at `e144742`. The release gate passed and this branch is ready to merge.
- Bot pacing implemented in this checkpoint: ordinary asks are sampled from a lower-biased 10–60 second distribution. Only a recent, directly observed transfer from the bot to the chosen opponent can use the 0.8–1.7 second re-ask path. Nonactive Fish/No Fish thoughts survive intervening public asks and decide at timer fire; counters still fit the authoritative six-second grace. Mapping, forced calls, and inheritance have separate thinking ranges. Custom speed changes the distribution shape without making ordinary asks instant.
- Tests: `npm test` passed 57/57. New pacing tests cover bounds/bias, the strict re-ask condition, delayed evaluation, and preservation of a declaration thought. A reconnect integration assertion now allows announcements generated live during reconnection while still rejecting replayable history in snapshots.
- Table motion implemented: all six public counts render matching face-down card stacks behind their banners. An ask highlights its two seats in brass/seafoam, draws a curved labeled request path, and either holds an X for five seconds or draws a return path with a card that flips face up, travels, and flips down. The existing announcement banner remains. Failed arrows are held independently for five seconds if another ask arrives; no past events are replayed or stored as table history.
- Browser evidence: a six-browser movement test selects a guaranteed hit and miss from the participants' private hands, checks per-seat stack counts (9→10 and 9→8), captures desktop/phone normal and reduced-motion frames, and confirms the earlier miss stays visible after the next accepted ask. The neighboring-seat path was changed from a cramped straight segment to a curve through open felt after screenshot review. `npm run test:e2e` passed 3/3 with a production build and health startup; `npm test` passed 57/57 before the last frontend-only refinements.
- Final review: the ask tag is a printed ticket so it does not look like a second card. The single moving card is smaller on phones and finishes its return face down. The live announcement is in normal document flow above the score, avoiding overlap when a browser captures a scrolled desktop page. The failed-ask hold is asserted in the browser test. Final checks passed: `npm test` 57/57, `npm run test:e2e` 3/3 with a production build and local health startup, and `git diff --check`. The final desktop screenshot shows the announcement above the score and clear of the Call a set panel. Render deployment remains a separate step.

## Current checkpoint

- Branch: `feature/human-like-bots` (created from `main` at `561dadb`).
- Milestone: Phase 5 release gate is complete. The tested feature branch was fast-forward merged into `main` and pushed to `origin/main` at `4cb533e`.
- Plan: `docs/BOT_IMPLEMENTATION_PLAN.md`.
- State: existing human-only games remain runnable. Hosts can fill open seats with illustrated bot players, add/remove individuals, and set preset or Custom difficulty per bot or for all bots. Each bot uses separate imperfect memory and bounded beliefs for choices. Requests use weighted scores and softmax; declarations use a conservative six-owner confidence bound with awareness and risk variation. The production frontend and Socket.IO server remain on one Node service.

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
- Phase 2b committed as `0670a65` and pushed to `origin/feature/human-like-bots`.
- Phase 3a: `strategy.js` scores every legal card/target request using success probability, set progress, information, turn control, disclosure, and score urgency. Stable softmax and preset random-move chance select requests. Declarations use a Fréchet/union lower bound across six exact owner marginals, awareness, separate Fish/No Fish thresholds, risk tolerance, and forced-call fallback. Nonactive bots can notice high-confidence calls at meaningful server action transitions. Preset risk/hand-size strength now vary. Bot brains reset on rematch; lifecycle timer tests added.
- Phase 3a committed as `cc29c44` and pushed to `origin/feature/human-like-bots`.
- Phase 3b: accelerated simulations now deliver only live public observations to independent bot brains. Added complete one-human/five-bot game simulations, a counter-window scheduling test, and room deletion/action-serial/rematch timer checks. Adjusted a live integration assertion so a bot's valid immediate declaration need not imply an earlier ask.
- Phase 4: added shared validation for five presets and seven Custom sliders; stored selections on bot seats through shuffle/rematch; wired controllers to their configured cognitive parameters and timing; added host-only fill/configure commands and public bot metadata without credentials. The lobby now exposes fill, add/remove, bulk and individual difficulty controls, and Custom sliders. Six distinct colorways of original inline SVG fish portraits identify bots in the lobby and game. Added unit/integration tests and a browser scenario.
- Phase 5a: added an opt-in, 72-game seeded benchmark to the simulation harness, recording win rates, request success, declaration precision, missed full-set windows, turn length, counters, elapsed/CPU time, and heap. Tuned Hard's strategy after its initial 12/24 split against Normal; it won 15/24 after tuning, while Normal beat Beginner 17/24 and Expert beat Hard 23/24. Results and limitations are in `docs/BOT_BENCHMARK.md`. Added live Socket.IO one-human/five-bot finish-at-five and mixed concurrent-room/reconnection tests. Updated `DESIGN.md` for bot portraits and host controls.
- Phase 5b: reviewed the branch diff and the private-view boundary, updated README bot/deployment instructions, inspected the mobile Custom slider screenshot, and moved the expanded editor below the bot identity for a readable two-column layout. The production build, server health probe, six-human browser flow, bot lobby flow, 390px and 320px widths, unit/integration tests, and whitespace check all pass.

## Remaining work, in order

1. Deploy the merged `main` branch using the single-service Render instructions in `README.md`, or host temporarily through Cloudflare Quick Tunnel.
2. Gather human playtesting feedback if further difficulty tuning is desired.

## Tests and known risks

- Baseline on this branch: `npm test` passed 19/19 tests; `npm run build` passed (Vite 6.4.6). No source files have changed.
- Phase 1a: `npm test` passed 22/22 tests; `npm run build` passed. No browser test was run because bot lobby controls are not visible yet.
- Phase 1b: `npm test` passed 22/22 tests after the command dispatch refactor. Build/browser tests not rerun for this server-only change.
- Phase 1c: `npm test` passed 26/26 tests. No production UI changes yet.
- Phase 1d: `npm test` passed 29/29 tests; `npm run build` passed; `git diff --check` passed. Browser test not rerun because the UI has no bot controls yet and the existing human flow is untouched.
- Phase 2a: `npm test` passed 33/33 tests; `npm run build` passed; `git diff --check` passed. No browser test was run for the server-only memory change.
- Phase 2b: `npm test` passed 39/39 tests; `npm run build` passed; `git diff --check` passed. Browser test not rerun; no UI changed.
- Phase 3a: `npm test` passed 45/45 tests; `npm run build` passed; `git diff --check` passed. Strategy and timer tests pass; existing browser flow not rerun yet.
- Phase 3b: `npm test` passed 47/47 tests; `npm run build` passed; `git diff --check` passed. Full mixed/all-bot games run in the deterministic pure-engine harness; live integration still covers bot actions, counters, reconnection, and stale timers in parts.
- Phase 4: `npm test` passed 51/51 tests; `npm run build` passed; `git diff --check` passed. The existing six-human Playwright flow passed. The new bot lobby/browser scenario passed after switching its difficulty selector to an accessible-role locator; desktop/mobile bot-lobby and desktop-game screenshots were inspected. At 390px the lobby has no horizontal overflow and fish avatars, individual selectors, and host controls remain readable; the 320px overflow check also passes. The first browser run failed because its test selector could not locate a visible combobox; the UI itself rendered correctly, and the corrected test passes.
- Phase 5a: `npm test` passed 53/53 after adding a live mixed-game finish and concurrent-room reconnect test. Opt-in 72-game benchmark passed in 27 seconds.
- Phase 5b: `npm test` passed 53/53. `npm run test:e2e` passed 2/2 with a fresh production build; Playwright's web server waited for `/api/health`, confirming the compiled frontend and API start together. The final Custom editor browser check passed at 390px and 320px without horizontal overflow. `git diff --check` passed. Desktop and mobile screenshots, including the revised slider layout, were inspected.
- Current internal `RoomState.history` is required by the existing shuffle mapping and server announcements. It must not be passed to bots or public snapshots.
- The strategy uses heuristic marginal beliefs and a conservative bound. The fixed 72-game benchmark gives initial calibration, but real human playtesting and larger random samples would refine it further; Expert should not be assumed to have perfect deduction.
- Live room tests cover a one-human/five-bot finish at five, bot actions, configuration, counters, reconnection, concurrent rooms, and timer cancellation. Accelerated complete games use a headless pure-engine harness. Render instance performance has not been measured; the benchmark reports local CPU/heap only.
- `room.botOptions = { delayMs, seed }` is an internal in-memory test injection only; there is no production HTTP or socket route for it. `room.botErrors` is bounded to 20 diagnostics and never projected to clients.
- Live one-human/five-bot game completion and forced-endgame behavior are covered by tests. Render instance performance has not been measured directly.
- The belief model uses bounded marginal probabilities. Declaration confidence uses a conservative joint lower bound rather than multiplying independent marginals.

## Exact next action for a fresh session

Run `git status --short` and `git branch --show-current`; read this file and `README.md`. The release gate passed and the bot feature is on `origin/main`. Render deployment is a separate operational step; the repository includes `render.yaml` and instructions for Render and Cloudflare Quick Tunnel. Keep bot decisions behind the private snapshot/public observation boundary if tuning the game later.

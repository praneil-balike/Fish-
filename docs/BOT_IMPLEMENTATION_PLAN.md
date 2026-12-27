# Human-like bots: implementation plan

## Goal and non-negotiable rules

Build one configurable bot decision engine for Beginner, Casual, Normal, Hard, Expert, and eventually Custom. A bot must act using only the same private hand and public observations available to the human in its seat. No bot decision module may accept `RoomState`, `owners`, another private hand, hidden deck order, or another bot's memory. Teammate bots keep separate memories. The server remains authoritative for all rules, including exact declarations, the six-second Fish priority window, turn inheritance, forced endgame, and immediate victory at five.

The existing player interface deliberately has **no replayable request history**. A bot may retain its own imperfect memory of live public announcements, but may not recover missed events from `RoomState.history` or a reconnect snapshot. Production uses no external model/API, database, or additional service.

## Existing architecture and seams

- `src/shared/engine.js`: pure state transitions for lobby, dealing, requests, declarations, inheritance, forced endgame, rematch, and invariant checks. It owns the canonical 54-card `owners` map. Each transition clones state and increments `revision`. Internal history exists for engine bookkeeping, not player access.
- `src/server/projection.js`: allowlisted per-seat snapshot. Includes only that seat's hand, public seats/counts/score/phase/claim, and legal card IDs for the current actor. It intentionally omits internal history and unresolved ownership.
- `src/server/index.js`: one Express/Socket.IO process with in-memory rooms, credential-based human seats, serial command handling, six-second grace expiry, snapshot broadcasting, and short public `game:announcement` events for requests and resolved sets.
- `src/client/main.jsx`: React landing/lobby/table. Lobby currently assumes all six humans connect before dealing. Game UI has no history feed and uses transient move notices.
- `tests/engine.test.js`, `tests/integration.test.js`, `tests/e2e/game.spec.js`: pure rules, six-client transport, and browser playthrough. `render.yaml` deploys one free Node service; memory is lost on process restart.

## Core boundaries and proposed files

```text
src/server/bots/
  config.js          Presets, slider mapping, validation, seeded RNG utilities.
  memory.js          Independent observations, attention, decay, reinforcement, forgetting.
  belief.js          Possible owners, limited propagation, bounded probability estimates.
  strategy.js        Legal ask scoring, stable softmax, declaration confidence/mapping.
  brain.js           Pure bot API: observe(publicEvent), decide(privateView, rng).
  controller.js      Per-room timers, stale-state guards, lifecycle, dispatch adapter.
tests/bots/
  infrastructure.test.js
  memory.test.js
  belief.test.js
  strategy.test.js
  simulations.test.js
```

Names may be adjusted to avoid unnecessary files, but keep the information boundary visible. `brain.js`, `memory.js`, `belief.js`, and `strategy.js` may import card catalog constants, never the authoritative engine or server room object. The controller receives an allowlisted `snapshot(state, botSeatId)` and current public announcement only. The server adapter alone can call existing engine transition functions and validate state.

## Bot seats and server command path

Add an explicit `isBot` field to seats, defaulting to false. Host-only lobby actions add/remove bots in open seats; a bot has no browser credential and is considered present for the six-seat ready check. A room owns a `Map<seatId, BotController>` separate from human sockets. Joining humans never replaces bots, and removing a bot is restricted to the lobby. Team shuffling remaps bot controllers and their seat identities along with human credentials/sockets. Rematch keeps bot occupants but resets their memory for the new game. The public projection includes `isBot`; the room invitation endpoint excludes bot-occupied seats.

Refactor accepted command dispatch into one server function that takes an authenticated actor seat and a command. Both human sockets and bot controllers use it, so the engine validations, revision checks, announcement timing, and `setState` publication stay identical. A bot controller cannot call an engine transition with a chosen outcome. Its only output is an ordinary command payload. Do not create synthetic Socket.IO clients or bot credentials.

For Phase 1, host-only bot add/remove commands are enough to exercise the infrastructure through integration tests; lobby controls arrive in Phase 4. The initial actor is still a human host. An all-bot headless test can use an isolated test fixture/controller harness; no production bot-host bypass is exposed.

## Scheduling and lifecycle

`setState` calls a bot reconciliation step after publishing snapshots/announcements. Each planned timer captures room ID, game ID, state revision, phase, seat ID, and claim ID where relevant. On fire, it checks that the room and bot still exist and that the action is still eligible; otherwise it discards the timer and reconciles. There is at most one active decision timer per bot. Remove timers on bot removal, rematch, room cleanup, and server close. Avoid recursive same-tick decision loops; accelerated tests inject a deterministic zero-delay scheduler with a bounded action count.

Normal play: the active bot may ask, declare, or choose an inheritor. All bots may consider a declaration only on meaningful public events, not repeated polling. In `NO_FISH_GRACE`, an eligible opposing bot may counter with Fish before the authoritative deadline. The original No Fish claimant waits for grace to end before submitting. In `DECLARING`, only the claimant submits exact mappings. In forced endgame, a remaining-team bot may volunteer and the final declarer submits remaining sets. All candidate commands are derived from the bot's own view. The engine rejects stale or invalid attempts. Room deletion and old timers must never resurrect a game.

## One cognitive engine, adjustable ability

### Configuration

`config.js` holds every balancing parameter and the five presets. Initial targets:

| Preset | Half-life (requests) | Notice chance | Deduction passes | Random ask | Declaration awareness | Delay |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Beginner | 3 | .65 | 0 | .40 | .45 | 4–9 s |
| Casual | 6 | .80 | 1 | .20 | .65 | 3–7 s |
| Normal | 12 | .92 | 2 | .08 | .85 | 2–5 s |
| Hard | 28 | .98 | 4 | .02 | .95 | 1–4 s |
| Expert | Unlimited | 1.00 | bounded convergence | 0 | 1.00 | .5–2 s |

Config also owns set-relevance/direct-involvement/success/failure retention multipliers, reinforcement, hand-size reasoning, uncertainty/noise, softmax temperature, ask scoring weights, separate Fish/No Fish thresholds, risk tolerance, and six-second reaction handling. Custom 0–100 sliders map monotonically to the same parameters. Seeded randomness is injectable in tests; production uses secure randomness or a nonpredictable seed.

### Memory and belief

Each bot stores only observations it noticed. Retention follows `2 ** (-requestsElapsed / halfLife)` as a one-time forget decision when request count advances, using conditional survival for the elapsed interval; forgetting is irreversible unless new public evidence arrives. Repeated observations reinforce surviving records. Successes, relevant sets, and direct involvement last longer. Current hand is always exact, even after a forgotten event. Public resolved sets are excluded from active beliefs.

Beliefs track possible owners and weighted probabilities for unresolved cards. Direct observed transfers can establish ownership until a later relevant transfer; failed asks exclude only the requested target at the observation time. Legal asks imply that a requester had **some other card** in the same set, not a named card. Hand-size constraints and bounded propagation vary by preset. Before probabilities, remove known impossible owners and the bot's own known hand; normalize over eligible seats. Weight hand sizes, remembered successes/failures, set participation, observation age, and uncertainty. Limit computation to 54 cards × 6 seats and a bounded iteration count. Do not multiply independent card probabilities to claim confidence in a correlated complete six-card assignment; use a conservative joint-confidence bound or calibrated heuristic.

### Action selection

Generate only legal requests from the snapshot's legal card list and opponents with cards. Score success probability, set progress, information gain, turn control, disclosure cost, and score urgency using central weights. Use numerically stable softmax after subtracting the maximum score; temperature and random-legal-move probability create varied human choices. Evaluate declarations once on meaningful state/event transitions with awareness probability, separate Fish/No Fish thresholds, risk tolerance, and score urgency. Map all six exact owners from belief, never the authoritative map. Beginner/Normal must be allowed to overlook valid calls and make occasional plausible wrong calls. Turn inheritance chooses among eligible teammates using the same public view. Forced declarations are required even at low confidence.

## Phased roadmap and checkpoints

### Phase 0 — planning and continuity (first commit)

- Inspect architecture and tests.
- Create this plan and `BOT_PROGRESS.md` on `feature/human-like-bots`.
- Commit docs before implementation.

### Phase 1 — safe infrastructure and basic play

1. Add bot seat occupancy/removal and public `isBot`, without changing human credentials.
2. Add a narrow bot view/command interface and one shared validated command dispatcher.
3. Add basic seeded random decision logic using only the bot view: valid asks, cautious speculative declarations, counter handling, inheritance, forced declarations.
4. Add cancellable scheduling with revision/game/claim guards and room/rematch cleanup.
5. Test mixed human/bot and accelerated all-bot complete games, stale timers, privacy, reconnect, and five-point end. Commit each working submilestone and update progress.

### Phase 2 — cognitive foundation

- Central presets/config, independent memory, attention, one-time decay, reinforcement, and limited belief/deduction.
- Deterministic tests for no forgotten-information resurrection and later-transfer invalidation.

### Phase 3 — strategic intelligence

- Probability estimation, weighted request scoring, stable softmax, declaration confidence, score urgency, Fish priority behavior, difficulty calibration.

### Phase 4 — player controls and artwork

- Host lobby Fill Empty Seats, per-seat add/remove, global/individual difficulty, Custom sliders (memory, deduction, intuition, judgment, awareness, risk, speed), clear bot labels and distinct fish avatars. Preserve phone layout and keyboard use.

### Phase 5 — simulations and release gate

- Accelerated headless benchmark: win rates, ask success, declaration precision, missed calls, duration, counter success, CPU/memory. Tune Normal conservatively. Run unit, integration, browser, production build, and Render-compatible start/health checks. Only then merge to `main`.

### Phase 6 — optional personalities

- Gambler, Accountant, Collector, Detective, Casual, Opportunist as config modifiers; defer until core is stable.

## Acceptance criteria

- One human plus five bots and mixed tables can reach immediate victory at five through the same rules. All-bot accelerated harness finishes without duplicate commands or deadlock.
- A bot decision receives only its own snapshot and live public announcements; tests prove it cannot read `owners`, other hands, internal history, or another bot's memory.
- Bot memories can disagree, forget irreversibly, and never receive missed/replayed requests on reconnect.
- Five presets and Custom use one engine; Normal behaves like a fallible casual player, Expert alone may approach perfect retention/bounded deduction.
- Exact six-card declarations, six-second counter, turn inheritance, and forced endgame are covered in mixed and all-bot tests.
- Timers cancel on stale revision/game/claim, removal, rematch, room deletion, and shutdown. Production uses bounded CPU/memory within one Render free service.
- Host can clearly identify/configure bots in the lobby; one to six humans can join, with remaining seats filled by bots. Existing no-bot games, privacy, reconnection, and responsive frontend still pass.
- Documentation and progress remain current at every checkpoint. No merge to `main` before the full release gate.

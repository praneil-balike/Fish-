# FISH — Multiplayer card game specification for Codex

> **Later rule corrections take precedence throughout this document:** Victory is immediate at five points. A turn holder who runs out of cards chooses which eligible teammate inherits the turn, unless only one is eligible. There is **no table or request history for players**: accepted requests are announced only when they happen and are not replayed in snapshots or on reconnect. Internal server events may support rules and tests but must not be exposed as a player history.

**Product goal:** Build a polished, browser-based, real-time implementation of our family's six-player Fish (also known as a form of Literature). A host creates a private room, shares one link with five cousins, and everybody plays from their own device without downloading an app or creating an account. The rules in this document take precedence over any other version of Fish, Go Fish, or Literature.

**Implementation instruction to Codex:** Treat this as the product requirements document and acceptance contract. Implement the actual playable full-stack application, not just a UI mockup. Inspect the existing repository before choosing file locations; if it is empty, scaffold the recommended stack below. Keep the game engine independent of transport/UI, implement and test the edge cases, then build the visual experience and document deployment. Make reasonable technical decisions without changing the game rules. Clearly report any deviations or incomplete requirements.

## 1. Quick reference

| Item | Rule |
| --- | --- |
| Players | Exactly 6 humans, 2 teams of 3 |
| Deck | Standard 52 cards plus 2 distinct jokers = 54 cards |
| Deal | 9 cards per player, uniformly shuffled |
| Scoring sets | 9 half-suits, each containing exactly 6 cards |
| Legal request | Ask an opponent for a card you do not own, from a half-suit represented in your hand |
| Correct request | Transfer card to asker; asker retains turn |
| Incorrect request | No transfer; target becomes active player |
| Fish | Declare exact owners of all 6 cards on your own team |
| No Fish | Declare exact owners of all 6 cards on the opposing team |
| Correct declaration | Declaring team earns that half-suit |
| Incorrect declaration | Opposing team earns that half-suit immediately |
| Priority | Fish may preempt an opposing No Fish for the same half-suit during a 6-second grace period |
| Empty hand | Cannot ask or be asked; may still declare in normal play |
| One team empty | Remaining team must declare every unresolved half-suit exactly; incorrect declarations award the empty team the point |
| Winner | Team with more half-suits after all 9 are resolved (at least 5 wins) |

## 2. Exact game rules

### 2.1 Deck and half-suits

Use 54 unique cards. The jokers must have distinct identities and artwork (e.g., red Joker and black Joker). Do not treat them as interchangeable. There is no draw pile or discard pile used for play.

| Half-suit ID | Display name | Cards |
| --- | --- | --- |
| `S_LOW` | Low Spades | 2♠, 3♠, 4♠, 5♠, 6♠, 7♠ |
| `S_HIGH` | High Spades | 9♠, 10♠, J♠, Q♠, K♠, A♠ |
| `H_LOW` | Low Hearts | 2♥, 3♥, 4♥, 5♥, 6♥, 7♥ |
| `H_HIGH` | High Hearts | 9♥, 10♥, J♥, Q♥, K♥, A♥ |
| `D_LOW` | Low Diamonds | 2♦, 3♦, 4♦, 5♦, 6♦, 7♦ |
| `D_HIGH` | High Diamonds | 9♦, 10♦, J♦, Q♦, K♦, A♦ |
| `C_LOW` | Low Clubs | 2♣, 3♣, 4♣, 5♣, 6♣, 7♣ |
| `C_HIGH` | High Clubs | 9♣, 10♣, J♣, Q♣, K♣, A♣ |
| `SPECIAL` | Eights & Jokers | 8♠, 8♥, 8♦, 8♣, red Joker, black Joker |

Every card belongs to exactly one half-suit. Ace is high only. A joker has no separate suit for the purposes of asking. Implement a canonical immutable card catalog and half-suit mapping; never duplicate this mapping in client and server logic.

Suggested card IDs: `S:2`, `H:10`, `D:A`, `C:8`, `JOKER:RED`, `JOKER:BLACK`. Cards have stable IDs independent of owner, display order, or game.

### 2.2 Teams, seating, initial deal

- Players choose a display name and join one of six seats. No duplicate occupied seats. Team names and colors may be customized in the lobby, with defaults **Reef** (teal) and **Current** (coral). Exactly three players per team.
- Seat order alternates teams around the table: A1, B1, A2, B2, A3, B3. Team membership does not change during a game.
- Host can start only with six connected players and valid teams. Use a server-side unbiased Fisher–Yates shuffle with a cryptographically secure random integer source; deal exactly nine cards to every player. No redeals based on hand quality.
- Randomly choose the first active player from all six. Show who starts. This is a default because the original rules do not specify who starts.
- The server is the sole authority on all card ownership, scoring and turn changes. Each player can see only their own hand; not even the host may see other hands.

### 2.3 Asking for a card

The active player may choose any opponent with at least one card, then request any single card satisfying all the following:

1. The card belongs to an unresolved half-suit.
2. The active player currently owns at least one card in that same half-suit (not necessarily of the same conventional suit for `SPECIAL`).
3. The active player does **not** already own the requested card.
4. The target is an opponent, not a teammate or the active player, and has a nonempty hand.
5. The game is in normal play with no declaration interrupt in progress.

There is no requirement that the active player have evidence that the target owns the card. No restriction on repeating a request later, if otherwise legal.

Example: if Ada holds 2♠ and 5♠, she can ask for 3♠, 4♠, 6♠, or 7♠. She cannot ask for 2♠ or 5♠, and these low spades alone do not allow her to ask for 9♠ or 8♠. If she also has 8♥, she can ask for any of the other eights or either joker that she does not already own.

**If the target owns the card:** immediately move that card from target to asker. The target does not get to choose whether to surrender it. The asker remains active and may choose any eligible opponent and any legal card next time. Update both hand counts and private hand views atomically.

**If the target does not own the card:** no cards move, and the target immediately becomes active. Do not ask the next clockwise player, draw a card, or introduce standard Go Fish rules.

Every accepted request, card name, target, and yes/no result is public to all six players and recorded in chronological history. Only actual accepted events appear in this history. Do not expose whether an unsubmitted or invalid request would have succeeded.

### 2.4 Fish and No Fish declarations

Any seated player, including a player with zero cards, can initiate a declaration at any time during **normal play**, regardless of whose turn it is. A declaration interrupts ordinary requests. Players do not need to own a card from the declared half-suit to call it.

- **Fish:** the declaring player asserts that all six cards in a chosen unresolved half-suit belong to their own three-person team.
- **No Fish:** the declaring player asserts that all six cards in a chosen unresolved half-suit belong to the opposing three-person team.
- In either case, the claimant must assign each of the six specific cards to one exact player on the asserted team. A player can be assigned zero, one, several, or all six cards. The number of cards assigned to a person is not enough: the precise identities matter. Every card must be assigned exactly once.
- The claimant alone enters their answer. Do not provide shared editing, automatic hints, a solver, live correctness feedback, or access to hidden hand data. Other players see who called, which half-suit, the declaration type and status, but not the draft assignments. External conversation is outside the app's control.
- Pressing the initial **Call Fish** or **Call No Fish** confirmation for a particular half-suit commits the call. It is not the final answer submission. Opening the menu or selecting a half-suit locally is not a call. The priority timestamp is the instant the server accepts the committed call, not the answer submission time.
- After committing, a claimant cannot cancel or change the half-suit/type. They can revise their draft mapping until they submit it. Require a final confirmation before submitting because there is only one attempt.
- The server checks the mapping against authoritative current ownership (frozen during the declaration). All six assignments must be correct to succeed. One wrong owner, or the half-suit being split across teams, makes a complete submitted declaration incorrect. A malformed or incomplete payload is rejected as input and does not score a point.
- Correct declaration: the claimant's team receives one point. Incorrect declaration: the opposite of the claimant's team receives one point, even if that team does not possess the half-suit. This applies identically to Fish and No Fish.
- After resolution, remove all six cards in that half-suit from every hand, regardless of actual distribution or scoring team. Mark the half-suit permanently resolved with its awarded team. Update scores, ownership, hand counts and phase in one atomic server transition. Resolved cards cannot be asked for or declared again.
- Broadcast the submitted assignment and actual owners of the six **resolved** cards, plus correct/incorrect and awarded team. Show a reveal animation without revealing any other cards. Record the result in public history. Do not reveal actual assignments before scoring.

A declaration can win a point for a team even if none of its players owned any of the declared cards. The object is accurate tracking, not necessarily possession at the moment of scoring.

### 2.5 Fish priority and the six-second grace period

This is a core rule, not an optional visual timer. Implement the following authoritative race semantics:

1. A Fish accepted first acquires the declaration lock immediately. It cannot be displaced by No Fish. Its claimant can begin submitting the mapping immediately.
2. A No Fish accepted first creates a pending claim and starts a **6,000 ms grace period** on the server. Ordinary requests and card movement stop immediately. The UI broadcasts the claimant, half-suit, and deadline to every player.
3. During the grace period, any player on the **other team** (the team that the original No Fish claims possesses the cards) may commit Fish for that **same half-suit**, even with an empty hand. The server accepts the first eligible such Fish and promotes it to the exclusive active claim. The No Fish claim is superseded without an attempt, penalty, or point. The replacement Fish may be wrong; it is then scored normally against its claimant.
4. No other calls, including Fish for a different half-suit or another No Fish, can interrupt that pending claim. Reject them explicitly without queuing them or changing game state.
5. If no eligible Fish reaches the server before the grace deadline, the original No Fish becomes the exclusive active claim. The original claimant can submit its exact mapping. Later Fish cannot displace it.
6. The original No Fish claimant may prepare a draft during the countdown, but the server must not accept final submission until the grace period is over. Disable the submission button until then. If superseded, discard that draft locally and reject any stale submissions server-side.
7. A single server-side event sequence determines order, not client clocks or who clicked first on their own screen. The grace interval is `[acceptedAt, acceptedAt + 6000)`; a claim arriving at or after the deadline is too late. Check the deadline in every relevant command handler as well as in the timer callback, so a delayed callback cannot extend the window. Store a deadline and a unique claim ID; ignore stale callbacks. Use a monotonic server clock for elapsed timing and a wall-clock deadline for client display.
8. One active or pending declaration globally at a time. After resolution, anyone eligible may call again. Do not queue unrelated declarations. The server must not reveal whether the assertion itself is true during the race.

**Example:** Team A calls No Fish for High Hearts at time 0. Team B's Fish for High Hearts reaches the server at +4.2 seconds. Team B gets the exclusive declaration attempt; Team A's No Fish disappears without scoring. If Team B's call arrives at +6.1 seconds instead, Team A keeps its No Fish attempt. If Team B called Fish first, Team A cannot override it.

**Turn behavior after a declaration:** preserve the active player from immediately before the interrupt if they still have cards. If that player is empty but their team still has cards, choose the next nonempty teammate in circular seating order. If an entire team is empty, enter the forced endgame described below. Do not give the turn to the claimant merely for making a call. This fallback is an implementation assumption for a rule that was not specified.

### 2.6 Empty hands, final cleanup and victory

- After every deal, successful transfer and resolved declaration, recompute eligible askers/targets and check terminal conditions.
- A player with zero cards remains at the table and can watch public actions and call Fish/No Fish during normal play. They cannot ask for a card or be the target of a request. Do not eliminate them from the room or remove their seat.
- If the active player owns cards but has no legal request (e.g., owns every card in every half-suit represented in their hand), show an explanation to that player and prompt a declaration. Do not add a pass rule or automatic declaration.
- As soon as all three players on one team have zero cards and unresolved half-suits remain, normal play stops. The remaining team must attempt to win every unresolved half-suit by giving the exact ownership of all six cards in each. Every unresolved card is necessarily held by that remaining team, but the app must not disclose the exact distribution.
- Enter a dedicated `FORCED_ENDGAME` phase. Let **any one** player on the remaining team volunteer as the final declarer, including an empty-handed teammate of that team. The first accepted volunteer becomes the single final declarer for all remaining half-suits. This first-volunteer mechanism is a proposed way to implement the unspecified choice of final declarer. There is no automatic nomination or shared answer editing. The empty team cannot interrupt forced cleanup with Fish/No Fish; the final-cleanup rule overrides normal declarations.
- The final declarer chooses the order of unresolved half-suits and submits a complete exact mapping for each, assigning cards only to players on their own team. Each is a forced Fish attempt: correct earns the remaining team one point, incorrect earns the empty team one point. Remove all six cards and resolve the half-suit after each attempt; continue automatically until none remain. No grace periods, card requests, repeated attempts, or early finish.
- If both teams have empty hands, there must be no unresolved cards; otherwise that is an engine invariant failure, not a new game rule.
- A game ends only when all nine half-suits have been awarded. A fifth point guarantees the result but does not end play early. Final scores sum to nine. No ties are possible. Show the winner, final score, each half-suit's awarded team, and a rematch option. No individual scoring.
- Rematch: after game over, host can return to a ready lobby with the same six seats and team assignments (players may change teams before starting). New game ID, new shuffle, new first player, clear state/history/declarations/scores. Never reuse stale game commands.

## 3. Room and player experience

### 3.1 Primary flow

1. Open the public website. Landing page offers **Create a room** and **Join a room**, plus a concise **How to play** panel.
2. Host chooses a name, creates a room and receives a private, unlisted invite URL such as `https://<your-game-domain>/room/<room-id>`. Provide Copy invite link and native share when supported, with a clipboard fallback. Show a join code as a secondary convenience if implemented.
3. Cousins open the link on any modern mobile or desktop browser, enter their name, and choose an available team seat. No accounts, sign-in, installations, or common Wi-Fi required.
4. Lobby shows six seats, team assignments, connection status, host indicator and start control. Allow optional team shuffle and switching available seats before start. Do not auto-start on sixth join; let host start explicitly. A seventh visitor is politely refused rather than given access to a game spectator feed.
5. Game screen opens for everyone, showing private hand, public table, score, request/declaration controls, and action log. No manual refresh needed.
6. After all nine sets are resolved, show the result and allow a rematch with the same room link.

### 3.2 Table layout

Desktop: a stylized overhead aquatic table with six seats arranged around a central pool. Keep your own seat and hand at the bottom; rotate other seats consistently relative to the viewer. Mark teammates and opponents clearly even for color-blind players. Use names, team icons, hand counts and status labels. The central pool contains the two scores, turn indicator and a compact nine-half-suit scoreboard; unresolved sets are neutral, resolved sets display awarded team and optionally correct/incorrect method in a detail view.

Mobile: avoid forcing a tiny circular layout. Use compact opponent/teammate rows, an anchored horizontally scrollable or wrapped private hand, a clearly labeled score, and a bottom action sheet for asking and declarations. Support landscape and portrait; never hide required controls below an inaccessible fixed footer.

- Active player: glowing ring + explicit text (e.g. `Your turn` or `Maya's turn`). Connected/disconnected and empty-hand labels are separate from turn indication.
- Every other player's hand is represented by card backs or a count only. Do not create hidden DOM nodes containing their cards.
- Sort the local hand by half-suit, then rank; provide clear grouping and easily distinguish low/high/special. Selected card/half-suit shows context, not a fake target hint.
- Ask interaction: choose eligible opponent, then a half-suit represented in your own hand, then one of its missing cards (or choose card first with a clear target confirmation). Show unavailable reasons, omit resolved sets, and confirm via **Ask for [card]**. Filter based only on your hand and public counts, never the target's private hand. Show the public request and result in the central pool, with a card transfer animation on success and a turn-passing animation on failure. Disable repeat submission while waiting for acknowledgment.
- Declaration interaction: prominently available for all seated players in normal play, not buried inside turn-only UI. Choose Fish or No Fish and an unresolved half-suit, then explicitly commit. Show a warning that one wrong assignment gives the point to the other team. During a No Fish grace interval, eligible opponents get a prominent same-set **Counter with Fish** action and server-synchronized countdown. All players see the pause. On promotion, immediately change the UI to the active Fish claimant.
- Assignment interface: six face-up card labels in a grid, each assigned to one of three named people on the asserted team. Provide accessible tap/click controls (e.g. per-card segmented choices or select menus); optional drag-and-drop is an enhancement, not the only input. Show `n/6 assigned`, allow corrections before final submission, then one irreversible submit. No autofill based on hidden state. Public viewers see the claim status, not assignment drafts.
- Forced endgame: prominent panel explaining why normal play stopped, a **I'll make the final declarations** button for the remaining team, final declarer name, remaining half-suits, and the same exact-mapping interface.
- History: public chronological feed of asks (who, target, card, success/failure), calls, preemptions, scores, turn changes, and phase changes. Offer expandable/scrollable history without making it a deduction assistant. Do not calculate inferred card locations for players.
- In-game rules button: explain the nine sets, legal asks, declaration scoring and priority. Do not cover essential controls permanently.

## 4. Art direction and design system

Create an original, polished, playful underwater aesthetic, closer to a premium family board game than a generic dashboard. Cards must remain recognizable as standard playing cards; art should support legibility and gameplay.

**Visual concept:** a moonlit shallow reef, illustrated fish and kelp, gentle ripples, bubble motifs, and carved shell/wood-like accents. The background should be low-contrast behind game-critical content. Use an original mascot (a small curious fish carrying a playing card) on the landing page and empty states. Use locally stored original SVG artwork drawn in code; no external image generation service, paid asset API, copyrighted character, or runtime image CDN is necessary.

| Token | Suggested color/use |
| --- | --- |
| Deep ocean | `#082D3C` — overall backdrop |
| Pool | `#12566B` — central table gradient |
| Sea glass | `#DFF5EB` — light text/high contrast surfaces |
| Sand | `#FFF4D8` — card face background |
| Reef teal | `#2DD4BF` — team A accents |
| Current coral | `#FB927B` — team B accents |
| Sun gold | `#F7CF68` — active turn, victory highlights |
| Ink | `#17333E` — dark card typography |
| Card red | `#AB263F` — hearts/diamonds on light cards |

- Use dark teal/navy for the aquatic shell, warm ivory card faces, subtle paper texture, crisp corner rank and suit marks, and original illustrated court-card silhouettes or simple suit art. Jokers should have distinctly different labels/patterns/colors, e.g. red clownfish and black anglerfish, both explicitly labeled Joker.
- Give card backs an original wave/fish-scale pattern. Keep animations restrained: a card glides between seats, a bubble/ripple appears on successful requests, a fish darts away on a miss, and a modest school-of-fish celebration follows a scored set. No unnecessary animation that delays actual state updates or requires others to wait.
- Scoreboard: nine small illustrated shell/card-set tokens with clear high/low and suit identifiers. Team tokens and icons provide a redundant visual cue beyond color. Use readable numeric scores, not only icons.
- Choose a friendly rounded heading font with a system fallback and a clean highly legible body font. Use local/system fonts by default. Avoid a busy background behind the cards and declaration inputs.
- Sound effects are optional, off by default or explicitly opt-in, with a persistent mute toggle. No autoplay music. Respect `prefers-reduced-motion`, keyboard navigation, visible focus, screen-reader labels, readable contrast and touch targets around 44px.
- Make the landing page feel designed (mascot, concise rules, prominent Create/Join actions), not a developer test screen. No placeholder stock art or unfinished lorem ipsum. Prioritize fast loading on a phone.

## 5. Recommended architecture

Use one full-stack TypeScript repository with one deployable Node.js service. This is a recommendation for a simple family game; equivalent stacks are fine if they satisfy the same authority, privacy, and realtime requirements. Avoid a microservice architecture or requiring six local servers.

- **Frontend:** React + Vite + TypeScript, responsive CSS, local SVG assets. React Router or equivalent for landing and room URLs. No heavyweight UI component dependency required.
- **Backend:** Node.js + Express (or equivalent) + Socket.IO for bidirectional real-time updates, with a small HTTP API for room creation/join and health checks if useful.
- **Shared:** TypeScript card catalog, public event DTOs, runtime validation schemas (e.g. Zod), and pure game-engine logic. Share types and legal-option derivation where safe; do not bundle server secrets or authoritative room state into the client.
- **Tests:** Vitest or equivalent for engine tests; Socket.IO integration tests for multiplayer behavior and privacy; Playwright or equivalent for browser flows. Use injected deterministic RNG and clocks in tests; secure randomness and actual server clock in production.
- **Deployment:** one long-running web-service process on a host supporting WebSockets, HTTPS, and Node (e.g. Render or Railway, subject to their current hosting options). Production serves the built frontend and Socket.IO from the same origin and port. Do not deploy solely to static GitHub Pages. Prefer one instance initially; do not add horizontal scaling without shared persistence and authoritative command coordination.
- **MVP storage:** in-memory room registry; no database or third-party account is needed. This is intentionally simple for family games. Room/game state survives browser refresh and transient player disconnects while the server process remains alive, but not server restart/redeploy or provider sleep that stops the process. Clearly document this limitation. For stronger reliability later, persist rooms, game state, seat-token hashes and deadlines in durable storage and restore them on startup; do not promise recovery until implemented and tested.

Suggested layout (adapt to existing project):

```text
fish/
  README.md
  FISH_CODEX_SPEC.md
  package.json                 # workspaces and root dev/build/start/test scripts
  package-lock.json
  .env.example
  .gitignore
  apps/
    web/
      src/
        routes/
        components/            # Table, Seat, Hand, AskPanel, DeclarationPanel, etc.
        realtime/
        styles/
      public/art/              # original local SVG assets
    server/
      src/
        index.ts
        rooms/
        transport/
        auth/
  packages/
    game/
      src/
        cards.ts
        state.ts
        rules.ts
        transitions.ts
        projection.ts
        protocol.ts
      tests/
  tests/e2e/
```

### 5.1 Authoritative state machine

Model explicit phases:

```text
LOBBY -> PLAYING
PLAYING -> NO_FISH_GRACE -> DECLARING -> PLAYING
PLAYING -> DECLARING -> PLAYING
NO_FISH_GRACE -> DECLARING (counter-Fish promoted)
PLAYING / DECLARING -> FORCED_ENDGAME -> GAME_OVER
DECLARING -> GAME_OVER
GAME_OVER -> LOBBY (rematch)
```

`FORCED_ENDGAME` has internal substates `awaiting_volunteer` and `assigning`; it stays in that phase until every unresolved set is scored. A declaration transition may instead lead to forced endgame or game over; evaluate terminal conditions before restoring ordinary play. Disconnection is a seat status, not a card-game phase. A presentation animation must never be a state-machine phase.

Example internal data model (conceptual, not a required exact interface):

```ts
type TeamId = 'A' | 'B';
type Phase = 'LOBBY' | 'PLAYING' | 'NO_FISH_GRACE' | 'DECLARING' |
             'FORCED_ENDGAME' | 'GAME_OVER';
type ClaimKind = 'FISH' | 'NO_FISH';

interface RoomState {
  roomId: string;
  gameId: string | null;
  hostSeatId: string;
  phase: Phase;
  revision: number; // monotonic within room; increment for accepted mutations
  seats: Seat[]; // stable seat IDs, name, team, connection status; never include credentials here
  activeSeatId: string | null;
  ownerByCard: Record<CardId, SeatId | null>; // null only for resolved cards after deal
  resolved: Partial<Record<HalfSuitId, Resolution>>;
  activeClaim: Claim | null;
  finalDeclarerSeatId: string | null;
  publicHistory: PublicEvent[];
}

interface Claim {
  id: string;
  kind: ClaimKind;
  halfSuitId: HalfSuitId;
  claimantSeatId: string;
  claimantTeamId: TeamId;
  assertedTeamId: TeamId;
  acceptedAtMs: number;
  graceDeadlineMs: number | null; // wall clock for display; monotonic equivalent held server-side
  interruptedActiveSeatId: string;
}
```

Use exactly one canonical source of card ownership; derive hands and counts from it, or maintain rigorously tested synchronized structures. Derive scores from resolved half-suits rather than storing independently mutable totals. Explicitly represent resolved sets and original claimant, awarded team, outcome, actual/submitted resolved mapping, and method (`FISH`, `NO_FISH`, `FORCED_FISH`).

### 5.2 Commands and realtime protocol

Suggested commands (names may vary). Every game-mutating request is authenticated by a server-verified seat session, never by trusting a client-supplied actor ID. Include unique `commandId`, current `gameId` when applicable, and relevant claim/half-suit ID. Send acknowledged success or structured error. Lobby actions must validate host permissions and seat availability.

| Client action | Required intent data |
| --- | --- |
| `room:create` | display name |
| `room:join` | room ID, name, available seat (or join then choose) |
| `room:resume` | room ID, private seat credential |
| `lobby:chooseSeat` | destination seat ID |
| `lobby:shuffleTeams` | host only |
| `game:start` | host only, full connected lobby |
| `game:ask` | game ID, target seat ID, card ID |
| `claim:call` | game ID, claim kind, half-suit ID |
| `claim:submit` | game ID, active claim ID, mapping `cardId -> seatId` |
| `endgame:volunteer` | game ID |
| `endgame:submit` | game ID, unresolved half-suit ID, mapping `cardId -> seatId` |
| `game:rematch` | host only after game over |
| `state:sync` | last known revision (optional) |

Server emits personalized `state:snapshot` after every accepted state mutation, including reconnects and automatic deadline expiry. A full small snapshot is simpler and safer than complex patches for six players. Optionally emit animation events, but snapshots are the source of truth. Every snapshot includes `revision`, `gameId`, public phase/players/counts/scores/history/claim/deadline, authenticated viewer identity, and **only that viewer's hand**. Clients ignore older revisions and reset drafts when game/claim changes. Include a server time sample to improve countdown display; only the server decides expiration.

Serialize state mutations per room. In a single Node process, use synchronous pure transitions inside the room command handler or an explicit per-room command queue; never interleave asynchronous mutation steps. Validate before mutation. Include idempotency for duplicate command IDs scoped to authenticated seat and game/room (especially ask/submit/reconnect retries). Reject stale game/claim IDs; consider revision for stale UI, but do not blanket-reject valid competing Fish calls merely because a newer revision opened their grace window. Enforce server-side deadline checks before claims and submissions. Publish state only after an accepted atomic transition. Socket disconnects must not invoke the game engine as if a player missed a turn.

### 5.3 Privacy, security and fairness

- Generate high-entropy opaque room IDs (e.g. 128-bit random), not sequential public IDs. The room link grants access to the lobby, not to a specific occupied seat. Optional short codes must be random, rate-limited, and never override seat authentication.
- Generate separate cryptographically random seat credentials, ideally via secure same-origin cookies or a securely scoped per-room browser token; store only token hashes server-side where practical. Reconnect using this credential. Never put it in the share URL, public state, public history, analytics or logs. A room link is a bearer invitation; share privately. No public room directory.
- Bind actions to the seat authenticated by the connection. Reject wrong room/game, out-of-turn requests, ineligible targets, malformed mappings, duplicate declarations, non-host management actions and attempts to claim another occupied seat.
- **Critical:** never broadcast the internal RoomState. Build explicit allowlisted public projections plus a private hand for each authenticated viewer; do not merely hide opponent cards with CSS. In the lobby there are no hands. Do not expose full deck, RNG seed, hidden ownership, private drafts, credentials or internal debug state via any HTTP route, socket message, source code, error payload or logs. Network inspection by a normal player must not reveal other live cards. Actual resolved-card owners and accepted request results are intentionally public.
- Runtime-validate all inputs (including name length, IDs, payload size, card membership and schema). Rate-limit room creation/join and abusive commands without delaying ordinary gameplay or valid grace-window counters. Escape names and render as text; constrain origins, use HTTPS/WSS in production, and avoid logging secrets. Protect cookie-authenticated mutations against cross-origin requests if cookies are used.
- No bots, score manipulation, reveal-all, host cheat controls, paid accounts, or automated card-counting/deduction aids in production. Seeded decks and debug views belong only in tests/dev fixtures, never in shipped production routes. Out-of-app collusion and a malicious operator with direct server access are beyond scope; do not claim perfect anti-cheat.

### 5.4 Disconnects and room lifecycle

- Keep seat and hand reserved for a temporarily disconnected player. Rejoining with the private seat credential restores the same seat, private hand, turn/claim state and complete public history. Refreshes do not reshuffle. A shared invite link alone cannot reclaim someone else's seat. If the token is lost, MVP has no insecure reclaim shortcut; document the limitation.
- Allow a reconnecting client to take over its prior connection and invalidate stale connection authority, preventing two clients from independently controlling the same seat. Never kick a player out of an active game for a transient disconnect.
- If a disconnected player is active or is the target of a proposed ask, retain them as a valid seat. The server can automatically answer an ask from authoritative ownership without needing the target online. If a disconnected active player or claimant must act, wait for their return; no turn timeout, bot, auto-pass or automatic failed declaration. Other players may still initiate declarations where phase rules permit. The six-second grace window continues in real time even if someone disconnects; reconnecting does not restart it.
- Keep the host seat credential through reconnect. In lobby, host may clear genuinely abandoned seats (invalidate their old credentials); never permit an active-game seat takeover or arbitrary kick. Host authority is limited to lobby/rematch and does not confer extra visibility. Provide a clear way for players to leave and create a new room if an abandoned game cannot continue.
- Bound room/history memory and implement sensible cleanup of inactive abandoned rooms (e.g. configurable 24-hour idle TTL, only when all players are disconnected). Do not expire a room while connected players are actively playing. Document the TTL and host-process restart limitations. All game history may remain in memory for an active game subject to a reasonable abuse limit that does not silently truncate normal gameplay.

## 6. Invariants and acceptance tests

### 6.1 Engine invariants

- After deal, exactly 54 distinct cards distributed across six seats; nine per seat. At all later times, live ownership and resolved cards partition the original deck.
- Each unresolved set has exactly six live cards, and each resolved set has zero live cards. `liveCardCount = 54 - 6 * resolvedSetCount`.
- Each live card has exactly one owner. No card transfers between teammates through asking. A successful ask preserves total live card count; a failed ask changes no ownership.
- Both teams have three stable seats. Player counts sum to live card count. Scores are nonnegative integers and sum to the number of resolved sets.
- In normal play, there is exactly one active eligible seat; no team is entirely empty. During interrupt, ordinary asks cannot mutate state. There is at most one pending/active claim globally. In forced endgame, only the final declarer may submit, and all live cards belong to the remaining team.
- A resolved set cannot be awarded twice. Game-over scores sum to nine and no live cards remain. A complete wrong answer scores exactly once for the opposite team.

### 6.2 Required test scenarios

Use deterministic fixtures and fake clocks; no flaky real-time six-second waits for unit tests. Include at least these cases:

| Scenario | Expected result |
| --- | --- |
| Build catalog and deal | 54 unique cards, 9 disjoint sets of 6, six hands of 9 |
| Low/high/special eligibility | Low spades cannot request high spades; 8♥ permits missing 8♣/jokers; red and black jokers distinct |
| Ask for own card, other set, teammate, empty opponent, resolved card, out of turn | Rejected; no state change or hidden information |
| Correct ask | Exactly one transfer, same active seat, public result |
| Incorrect ask | No transfer, target becomes active |
| Correct Fish / No Fish | Claimant team scores; all 6 cards removed |
| Wrong Fish / No Fish, including split across teams | Opposite team scores; all 6 cards removed from actual owners |
| Incomplete, duplicate, foreign-team or unknown-card mapping | Invalid payload rejected without scoring; valid complete wrong mapping is not rejected as malformed |
| Declaration by non-active or empty-handed player | Allowed in normal play |
| Fish first | Exclusive immediately; later No Fish rejected |
| No Fish then opposing Fish at 5,999 ms | Fish preempts; original attempt has no score; old submission rejected |
| No Fish at 6,000 ms or later | Grace closed; counter-Fish rejected; No Fish retains attempt |
| No Fish then same-team Fish / different-set Fish | Rejected; original deadline remains |
| No Fish final submit during grace | Rejected without scoring |
| Grace timer fires late / stale timer callback | Cannot extend deadline or mutate a replacement claim |
| Two simultaneous asks / duplicate network retries | Ordered, validated, idempotent; no double transfer |
| Simultaneous declarations | Exactly one wins the lock, except valid priority override |
| Active seat emptied by declaration | Next nonempty teammate takes turn, unless forced endgame |
| Successful transfer empties last opposing hand | Forced endgame immediately; no additional asks |
| Final declarer volunteer race | First eligible volunteer selected; no other seat can submit |
| Multiple forced sets, mixed answers | One scoring attempt per set, correct/incorrect awarded appropriately, end only after all resolved |
| Team reaches 5 points with sets left | Continue play until 9 resolved |
| Empty team wins forced misses | Empty team may win overall; final score correct |
| Reconnect during ordinary play, grace, active claim, forced endgame | Same seat/hand restored; grace deadline unchanged; no double mutations |
| Unauthorized spectator/extra join/forged seat | Refused; no private state leakage |
| Privacy across all six socket clients | Each sees only its own live hand and legitimate public information, even in error messages |
| Rematch | Same room, new game ID/deal, zero scores, no stale claims; old commands rejected |

Add a randomized/property-style engine test checking invariants over legal action sequences, including arbitrary correct/incorrect declarations to reach terminal states. For end-to-end testing, use six independent browser contexts (not six tabs sharing one cookie/token), exercise room creation, link joining, requests, interrupt, scoring, reconnect, and rematch. Add a mobile viewport test and verify keyboard operability of request and declaration controls.

## 7. Running and deploying

Implement and document root scripts with a consistent package manager; npm is the proposed default. Commands below are the intended interface of the generated repository, not commands that work before Codex builds it.

```bash
npm ci                 # after lockfile exists; use npm install when scaffolding
npm run dev            # start Vite + backend together, with same-origin dev proxy
npm test               # rules + integration tests
npm run build          # build shared package, client and server
npm start              # serve production build and Socket.IO on one port
```

- In local development, display the actual frontend URL, normally `http://localhost:5173`, with Vite proxying API and socket traffic to the backend. Open six independent browser profiles/contexts to simulate six players on one machine. For testing from phones on the same Wi-Fi, bind the dev service to the LAN as appropriate and use the computer's LAN IP; this is not a substitute for internet hosting.
- In production, serve the Vite build via the Node server and configure client-side route fallback for `/room/:id` without swallowing API/socket routes. Bind to `0.0.0.0` and the host-provided `PORT`, with a local default. Socket connections should use same-origin URLs; never hardcode `localhost` in production bundles. Add a health endpoint, production environment configuration, and clear startup errors if the frontend build is missing.
- Put the generated project in a Git repository. Deploy to a Node-capable service that supports WebSockets/long-lived connections and provides a public HTTPS URL. Example deployment recipe: connect the repository to a Render Web Service, set build command `npm ci && npm run build`, start command `npm start`, configure any environment settings, and deploy one instance. Verify the provider's current requirements and plan behavior when deploying. A service that sleeps or restarts can erase an in-memory game; choose an always-running option if available or add durable storage before relying on recovery.
- Once deployed, visit that public URL, create a room, and share its invite URL. The host's laptop does not need to stay on; the hosting service must stay running. All six phones/laptops independently maintain a real-time connection to the same room. Do not require cousins to install Node, Git, Codex, or anything besides a browser.
- Include `.env.example` without secrets, the Node version supported by the chosen dependencies, lockfile, deployment instructions, health-check URL and any provider-specific configuration required. Do not require database credentials for the in-memory MVP. Verify production direct navigation to an invite link and a real WebSocket connection, not just local rendering.

## 8. Delivery checklist for Codex

Implement in vertical slices; do not stop after generating a plan.

1. Scaffold the app, card catalog, pure engine, and invariant tests. Implement room creation/join and the secure per-player projection.
2. Build a functional six-client lobby and normal play loop; test valid and invalid requests end-to-end.
3. Implement Fish/No Fish, server-authoritative grace arbitration, card removal, score, forced endgame, rematch, and deterministic race tests.
4. Add reconnect handling, stale command protection, input validation, error feedback and multiplayer privacy tests.
5. Build the polished responsive aquatic interface, original SVG artwork, animations, accessible assignment UI and public history. Verify with desktop and mobile screenshots, checking overflow and legibility; do not sacrifice correctness for art.
6. Run lint/type checks if configured, all tests, a production build, and a six-client smoke test. Fix failures rather than merely listing them. Include clear README instructions for local and public hosting. Report what actually passed, what was not tested, and remaining limitations; do not claim live deployment unless actually deployed.

**Definition of done:** Six people on separate browsers can join the same hosted room via one invitation link, receive private hands, complete a game under the specified rules including competing Fish/No Fish calls, see accurate scoring and start a rematch. The interface looks intentionally designed and works on phones. The production service never sends other players' unresolved cards to unauthorized clients.

## 9. Explicit assumptions to review with the family

The original rules are preserved; the following are implementation choices where details were unspecified or where the spoken explanation had two possible values. Keep these easy to adjust in the engine if the family plays differently.

- Grace is **six seconds**, using the final stated value rather than the earlier reference to five seconds. It applies only when the opposite team counters a No Fish with Fish for the same half-suit.
- Calls lock the game immediately; unrelated claims are not queued. A committed call cannot be withdrawn. No ordinary turn timer, declaration-answer timer, automatic pass, or automatic forfeiture was added.
- Both jokers have distinct identities. First player is random. A resolved set is removed from all hands, and all nine sets are played out even after a team reaches five points.
- Normal play resumes with the interrupted active player when possible; if their hand is empty, the next nonempty teammate in seat order takes over. This is not a new clockwise turn rule for failed asks.
- Forced endgame uses a first-volunteer mechanism for one member of the remaining team to declare every leftover set. Normal counterclaims are disabled in this special phase.
- Accepted requests and resolved-set assignments are visible in public history; declaration drafts and unresolved opponent hands are private. No automated deduction aids are provided. Lobby team choice, host controls and room lifecycle are software conventions, not additional card-game rules.

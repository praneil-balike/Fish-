# Fish on the Reef

A private, six-seat, real-time Fish card game for friends and optional fish players. The frontend and Socket.IO server run from **one Node.js process** in production. Each person needs only a browser and the room invitation link.

The tabletop visual system is documented in [`DESIGN.md`](DESIGN.md). The project-local Impeccable design skill is installed in [`.agents/skills/impeccable`](.agents/skills/impeccable); [`DESIGN_REVIEW.md`](DESIGN_REVIEW.md) records the desktop and mobile critique and revisions.

## Run locally

Requires Node.js 20 or newer and npm.

```bash
npm ci
npm run dev
```

Open **http://localhost:5173**. Vite proxies `/api` and `/socket.io` to the Node server on port 3000. Create a room, then open the invite link in up to five *independent browser profiles or private contexts*; tabs in one profile share the same seat credential. The host can fill remaining seats with bots, add bots individually, and choose Beginner, Casual, Normal, Hard, Expert, or Custom settings. Each bot has its own difficulty selector; Custom has seven 0–100 sliders. The host deals when all six seats are filled and connected. Everyone then gets up to 2½ minutes to study their private hand; play starts sooner when all human players press **I’m ready**. Bot seats count as ready immediately.

```bash
npm test        # engine, bot, and Socket.IO integration tests
npm run test:e2e # six-human and one-human/five-bot Chrome flows
npm run build   # compile the frontend
npm start       # serve the built frontend and sockets on one port
BOT_BENCHMARK=1 npx vitest run tests/bots/simulation.test.js --reporter=verbose
```

For a production-style local check, open `http://localhost:3000`, visit `http://localhost:3000/api/health`, and navigate directly to a `/room/<id>` invitation URL after `npm run build && npm start`.

The browser test uses an installed Google Chrome and writes desktop/mobile game screenshots to `test-results/` for review. It launches the same production server, exercises a complete game to five points, a No Fish counter, reconnect, rematch, and bot lobby setup. Seeded bot results are recorded in [`docs/BOT_BENCHMARK.md`](docs/BOT_BENCHMARK.md).

## Deploy on Render's free web service

1. Push this repository to your own GitHub repository. The included [`render.yaml`](render.yaml) defines **one** Node web service on the free plan with build command `npm ci --include=dev && npm run build`, start command `npm start`, and health check `/api/health`.
2. In [Render](https://dashboard.render.com/), create a **Blueprint** from that repository and review the service. No database, payment method, environment secret, or second hosting instance is required by the app. Keep a single instance because rooms live in the Node process.
3. When deployment is live, open its HTTPS URL, create a room, and send the **Copy invite** link to up to five people. Fill any remaining seats with bots. Each person can join from their own phone or computer without an account. Render hosts the game; keep at least one human browser connected during play so the free service stays awake.
4. Check `https://<your-service>.onrender.com/api/health` for `{"ok":true}`. Direct room links and Socket.IO use that same origin, including WSS under HTTPS.

Render's [free service documentation](https://render.com/docs/free) says a free web service spins down after 15 minutes without inbound HTTP requests or WebSocket messages. The game sends a client heartbeat every 60 seconds while connected, and Socket.IO reconnects automatically after transient disconnects. **An open, connected game should stay awake.** If every browser is closed or mobile background throttling prevents all heartbeats for 15 minutes, Render can spin down the process. A spin-down, restart, deploy, or free-tier interruption erases in-memory rooms and hands; after a cold start, players must create a new room. Reconnection restores a seat only while the same server process still holds that room. The idle-room cleanup timer is 24 hours by default and applies only when everyone is disconnected. This is the unavoidable limit of the no-database free setup, so finish a game while players are present.

Render's [WebSocket documentation](https://render.com/docs/websocket) covers same-port WebSocket connections; [health check documentation](https://render.com/docs/health-checks) describes `healthCheckPath`. Free instance availability and policies can change, so review Render's current dashboard before deploying.

## Temporary public link with Cloudflare Quick Tunnel

This alternative runs on your computer, so keep both the server and tunnel running during play. Install `cloudflared` from [Cloudflare's official instructions](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), then run:

```bash
npm ci
npm run build
npm start
```

In another terminal:

```bash
cloudflared tunnel --url http://localhost:3000
```

Cloudflare prints a temporary `https://…trycloudflare.com` address. Open that address, create a room, and share the **room invitation link generated there**. Quick Tunnels require no Cloudflare account, subscription, or router port forwarding. The URL changes when the tunnel restarts; stopping your Node process loses active games.

## Rules and privacy

The game uses 54 unique cards: the standard deck plus red and black jokers. The nine six-card half-suits are low and high of each suit, and the four eights plus two jokers. The server shuffles and owns the only live card-to-seat mapping. Every socket receives the public table plus **only its own private hand**. A room URL grants access to an open lobby seat, never another player's seat. A separate random credential is stored in that browser's local storage and is used for reconnects. Losing it means an occupied seat cannot be reclaimed in this version. The host may clear a disconnected seat only in the lobby.

After the deal, no asks or declarations are allowed during the hand-review countdown. It ends at 2½ minutes or as soon as all six seats are ready. Fish and No Fish require exact card-to-person assignments. A No Fish call opens an authoritative six-second counter window for the opposing team's Fish on that same set. Play stops at **five points immediately**. If a turn holder loses their last card, they choose an eligible teammate to inherit the turn; one eligible teammate is selected automatically. If a team empties, a volunteer from the remaining team makes forced declarations until a team reaches five. Full game rules are in [`FISH_CODEX_SPEC.md`](FISH_CODEX_SPEC.md), with the user-requested corrections overriding its older end, turn, and history text.

**Memory rule:** There is no table history. All connected players briefly see each accepted request and its yes/no result as it happens; the notice disappears after five seconds. The server does not include past requests in game snapshots or replay them after reconnecting. A scored set's exact ownership is shown briefly at resolution, then only the claimed set and point remain visible. This rule overrides the older history requirements in `FISH_CODEX_SPEC.md`.

Bots use only their own private hand, public hand counts, and live announcements. Each bot has separate, imperfect memory and no seat credential. Bot settings and fish portraits are public; a bot's hidden beliefs and another player's cards are not.

Ordinary bot asks pause for a lower-biased 10–60 seconds so players can process the table. A recently transferred card that a bot can directly ask back is the rare quick exception. Fish/No Fish calls and exact-owner submissions also include thinking time; counters remain inside the six-second Fish priority window. During a request, every public hand count has a matching face-down stack, the two seat banners light up in different colors, and the named card follows an ask/return path. A failed ask keeps its X on the table for five seconds, including when another move begins.

### Configuration

Copy [`.env.example`](.env.example) only if you want to change defaults. `PORT` defaults to 3000; Render supplies it automatically. `ROOM_TTL_HOURS` defaults to 24. No database or paid infrastructure is used.

# Krikbuzz Live — Trust-First Real-Time Cricket Match Centre

> **"The only match centre where every number is provable, every reconnect is lossless, and the AI can't lie."**

Krikbuzz Live is a mobile-first, real-time cricket match centre built for high-concurrency match viewing. Every delivery updates fans over WebSockets in under a second, reconnecting clients recover every missed ball in exact sequence order with zero duplicates, and all AI commentary and Q&A are strictly grounded in persisted match data.

---

## Architecture

```mermaid
flowchart LR
  Sim["Demo Simulator / Admin /simulate<br/>(Redis Leader Lock sim:lock:demo)"] -->|"Atomic Counter $inc seq"| Mongo[("MongoDB Atlas<br/>balls, matches, counters,<br/>predictions, chat")]
  Sim -->|"Publish match:demo"| Redis[("Upstash Redis<br/>Pub/Sub + Sliding Window")]
  Sim -.->|"Async Queue (non-blocking)"| Comm["Commentary Worker<br/>Gemini -> Groq -> Template"]
  Comm -->|"type: commentary"| Redis

  Redis -->|"Fan-out"| API1["API Instance 1<br/>Express + wsHub"]
  Redis -->|"Fan-out"| API2["API Instance 2<br/>Express + wsHub"]

  API1 <-->|"WS /ws?matchId&since<br/>REST /api/*"| Web["Next.js Mobile-First PWA<br/>Scoreboard, Feed, Predict, Chat, Ask AI"]
  API2 <-->|"WS /ws?matchId&since"| Web

  Web -->|"POST /ask"| Ask["Ask-the-Match Agent<br/>Mongo Aggregations + Numeric Validator"]
  Ask --> Mongo
```

### Stack
- **`/api`**: Node 20, TypeScript (strict), Express, `ws`, Mongoose (MongoDB Atlas), `ioredis` (Upstash TLS / local Redis), `zod`, `bcrypt`, `jsonwebtoken`, `web-push`, `vitest` + `supertest`.
- **`/web`**: Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, PWA Service Worker (`sw.js`) + offline scorecard cache + Web Push + Web Speech API.
- **`/scripts`**: `load-test.ts` (50 concurrent WebSocket clients + forced reconnect gap test).
- **Deploy**: API on **Render** (`render.yaml`, Node free tier from `/api`), Frontend on **Vercel** (Next.js from `/web`).

---

## How the Core Guarantees Work

### 1. How a Reconnecting Fan Gets Missed Balls (Lossless Replay)
When a client connects or reconnects to `WS /ws?matchId=<id>&since=<seq>`:
1. **Subscribe & Buffer**: The server registers the WebSocket in `buffering` mode on the match room and ensures the instance is subscribed to Redis channel `match:<id>`. Any live balls arriving from Redis during replay are queued in an in-memory buffer for that socket.
2. **DB Replay**: The server queries MongoDB `balls.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 })` and streams every missed delivery in ascending `seq` order.
3. **Flush & Deduplicate**: The server drains the live buffer, skipping any ball with `seq <= lastSentSeq` so concurrent DB/Redis transitions never duplicate or reorder balls, then sends `{"type":"ready","lastSeq":...}` and transitions the socket to `live` mode.
4. **Client Resilience**: The Next.js hook (`useMatchSocket.ts`) reconnects with exponential backoff + random jitter, tracks `seenSeqs` locally, and shows a *"Reconnecting… catching up from ball #N"* banner until `ready` arrives.

### 2. How the AI Is Stopped From Inventing Stats (Grounded AI)
- **Zero LLM Arithmetic**: Every statistic (runs, wickets, legal overs, run rate, partnerships, top scorers, bowling figures) is computed in pure TypeScript (`scoreboard.ts`) or MongoDB aggregation pipelines (`askAgent.ts`).
- **Fixed Tool Registry**: `POST /api/matches/:id/ask` routes questions over 7 fixed tools (`top_scorer`, `wickets_by_bowler`, `run_rate`, `over_runs`, `partnership`, `last_n_balls`, `match_summary`). Off-topic questions and prompt-injection attempts return `"I don't have that in this match's data."`.
- **Numeric Validator + Templated Fallback**: Before returning an LLM-phrased answer, `validateNumbersInAnswer()` extracts every integer and decimal in the text and verifies it exists in the Mongo tool output. If any ungrounded number appears, the LLM text is discarded and a deterministic templated answer from the tool output is returned.
- **Source Chips**: Every grounded answer returns `"sources": { "fromSeq": X, "toSeq": Y, "label": "based on balls #X-#Y" }`.
- **Non-Blocking Commentary (M6a)**: Balls are persisted and broadcast immediately with `commentary: null`. An async background queue generates one line from that ball's data only (with deterministic template fallback) and pushes `{"type":"commentary","seq":N,"text":"..."}`.

### 3. What Breaks First at 100,000 Fans & Mitigations
1. **Single-Process WebSocket Connections & Fan-out Bandwidth**:
   - *Bottleneck*: A single Node process hits file-descriptor, event-loop, and socket-write limits around tens of thousands of concurrent sockets.
   - *Mitigation*: Horizontally shard stateless WebSocket gateways behind a Layer-4/7 load balancer connected via Redis/NATS Pub/Sub, serialize each broadcast frame **once** per room, and batch high-frequency updates.
2. **Reconnect Storms Hitting MongoDB**:
   - *Bottleneck*: If 100k mobile clients drop simultaneously on a flaky cell tower and reconnect at the exact same millisecond, `balls.find({ seq: { $gt: since } })` floods MongoDB.
   - *Mitigation*: Client-side exponential backoff with full jitter, serving recent replay windows (`last 200 balls`) from a **Redis ring buffer** instead of MongoDB, and routing `GET /api/matches/:id/balls?since=` through **CDN-cached immutable seq pages**.
3. **LLM Cost / Latency Under Load**:
   - *Bottleneck*: Generating commentary per fan or unbounded `/ask` bursts would exhaust API quotas.
   - *Mitigation*: Commentary is generated **once per ball** in a central background queue and fanned out to all 100k fans; `/ask` responses for identical questions at the same `lastSeq` are cached in Redis.
4. **Chat Write Amplification**:
   - *Bottleneck*: Broadcasting every chat message from 100k fans to 100k sockets creates $O(N^2)$ traffic.
   - *Mitigation*: Partition chat into sharded fan rooms (~500 fans/room) and sample/rate-limit broadcasts per room.

---

## Setup & Running Locally

### 1. Environment Variables
Copy `.env.example` to `.env` and fill in your MongoDB Atlas URI, Redis URL (Upstash `rediss://` or local `redis://localhost:6379`), a 64-byte hex `JWT_SECRET`, admin credentials, and Gemini/Groq keys:

```bash
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Optional local Redis via Docker:
```bash
docker compose up -d
```

### 2. Install & Run API + Web
```bash
# Terminal 1 — API + Simulator + WS Hub (http://localhost:4000)
cd api
npm install
npm run dev

# Terminal 2 — Mobile-first Next.js Web UI (http://localhost:3000)
cd web
npm install
npm run dev
```

### 3. Running 2 API Instances (G1 Scaling Demo)
Both instances share MongoDB Atlas + Redis Pub/Sub (`match:demo`), while `sim:lock:demo` in Redis guarantees only one instance runs the ball simulator:
```bash
# Terminal 1
PORT=4001 npm --prefix api run dev

# Terminal 2
PORT=4002 SIMULATOR_ENABLED=true npm --prefix api run dev
```

---

## Deployment (Render API + Vercel Web)

### 1. API & WebSocket Hub on Render (`/api`)
[render.yaml](render.yaml) defines **only** the `krikbuzz-api` Node web service (free plan, `rootDir: api`, health check `/api/health`).

1. In Render, click **New → Blueprint** and connect this GitHub repository.
2. Render creates `krikbuzz-api` with `buildCommand: npm ci --include=dev && npm run build` and `startCommand: npm start`.
3. Set the required environment variables (marked `sync: false`):
   - `MONGODB_URI` — MongoDB Atlas connection string
   - `REDIS_URL` — Upstash Redis TLS URL (`rediss://...`)
   - `ADMIN_EMAIL` & `ADMIN_PASSWORD` — seeded admin account
   - `DEMO_FAN_PASSWORD` — password for the demo fan account
   - `GEMINI_API_KEY` (and optional `GROQ_API_KEY`)
   - `CORS_ORIGIN` — your Vercel frontend URL(s), comma-separated (e.g. `https://krikbuzz.vercel.app` or `https://krikbuzz.vercel.app,http://localhost:3000`; trailing slashes are ignored and wildcard subdomains like `https://*.vercel.app` are supported)
   - `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` — Web Push keys for wicket alerts
4. Keep the free-tier service awake by pinging `https://<your-api>.onrender.com/api/health` every 10 minutes with a cron/uptime monitor.

### 2. Frontend on Vercel (`/web`)
1. In Vercel, import the same GitHub repository and set **Root Directory** to `web`.
2. Framework preset: **Next.js** (default build command `next build`).
3. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL=https://<your-api>.onrender.com`
   - `NEXT_PUBLIC_WS_URL=wss://<your-api>.onrender.com`
4. Deploy. After Vercel assigns the production domain, confirm it is listed in Render's `CORS_ORIGIN` (and redeploy Render if updated).

### 3. Single-Origin Live Link (Recommended for Automated Tests)
Because Vercel serverless cannot proxy WebSocket upgrades (`/ws`), the **Render URL** (`https://krikbuzz-api-j1n8.onrender.com`) acts as the **single-origin live link**:
- All `/api/*` REST endpoints and `WS /ws` upgrades are served directly by Express + `wsHub` on Render.
- When `FRONTEND_URL` is set (configured in `render.yaml` to `https://krikbuzz-six.vercel.app`), Render reverse-proxies all non-`/api`, non-`/ws` `GET`/`HEAD` requests (`/`, `/status`, `/_next/*`, `/sw.js`, `/manifest.json`, `/icon.svg`) from the Vercel deployment — keeping zero extra RAM overhead on Render's free tier.
- `web/next.config.ts` also rewrites `/api/:path*` to `NEXT_PUBLIC_API_URL` so REST calls work directly on the Vercel URL too.

---

## API & WebSocket Contract

| Method / Proto | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{"status":"ok"}` |
| `GET` | `/api/status` | Public | Live WS count, p50/p95 latency, `lastSeq`, simulator state |
| `POST` | `/api/auth/signup` | Public | `{email, password, name}` → `{token, user}` (always role `fan`) |
| `POST` | `/api/auth/login` | Public | `{email, password}` → `{token, user}` (rate-limited) |
| `POST` | `/api/auth/demo` | Public | One-click demo fan token for judges |
| `GET` | `/api/matches` | Public | Match list with computed live scoreboard |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Ordered balls with `seq > since` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Lossless replay + live `"type":"ball"` (`seq`), `"commentary"`, `"chat"`, `"leaderboard"`, `"innings_summary"` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{innings, over, bucket}` (`0-5` \| `6-10` \| `11+`), locks when over starts, `409` on duplicate |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live ranked prediction scores (`10` exact / `3` adjacent) |
| `GET` / `POST` | `/api/matches/:id/chat` | Bearer (`POST`) | `{text}`, 5 msgs / 10s (`429`), 2-layer fail-open moderation (`422`) |
| `POST` | `/api/matches/:id/ask` | Public | `{question}` → `{answer, sources, toolUsed, validated}` |
| `POST` | `/api/matches/:id/simulate` | Admin (`401`/`403`) | Simulates next delivery immediately |
| `GET` / `POST` | `/api/push/*` | Public | VAPID key & Web Push wicket alert subscriptions |

---

## Tests & Load Test Results

### Automated Unit & Contract Tests (`api`)
```bash
cd api
npm test
```
Covers:
- Pure scoreboard math (wides, no-balls, byes, leg-byes, wickets, over rollover, innings 2 chase & momentum formula)
- Auth roles & privilege escalation prevention (`401`, `403`, `ADMIN_EMAIL` seed)
- WebSocket `< 1s` fan-out & reconnect replay with zero gaps/duplicates
- Prediction over-locking, `409` duplicate prevention, idempotent `10/3/0` scoring, and live leaderboard
- Chat `429` sliding-window rate limit, `422` English/Hinglish + LLM moderation, and fail-open timeout handling
- Ask-the-match Mongo aggregations, numeric hallucination fallback validator, prompt-injection & refusal guardrails
- G1 two-instance Redis Pub/Sub cross-fan-out, G2 innings summary (3 highlights), and Web Push subscription

### 50-Client WebSocket Load Test (`scripts/load-test.ts`)
Run against the live API server (`http://localhost:4000` backed by MongoDB Atlas + Upstash Redis):
```bash
./api/node_modules/.bin/tsx scripts/load-test.ts
```
**Measured Results (21 Dec 2026):**
- **Concurrent Clients**: `50` WebSocket clients subscribed to `demo`
- **Balls Broadcast**: `5` deliveries (`250 / 250` frames delivered, `0` missing)
- **Fan-out Latency**: `min = 36 ms`, `p50 = 61 ms`, `p95 = 96 ms`, `max = 100 ms` (target `< 1000 ms`)
- **Forced Reconnect Gap Test**: Disconnected client #0 at `seq #41`, simulated 3 balls during disconnect + 1 concurrent live ball, reconnected with `since=41` → received contiguous `[42, 43, 44, 45, 46]` (`Lossless reconnect passed: true`).

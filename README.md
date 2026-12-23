# Krikbuzz Live

A cricket match centre that streams sequenced deliveries, replays missed events on reconnect, and grounds match Q&A in stored ball data.

## Live links

- Web: [krikbuzz-six.vercel.app](https://krikbuzz-six.vercel.app/)
- API health: [Render `/api/health`](https://krikbuzz-api-j1n8.onrender.com/api/health)
- Live status page: [web `/status`](https://krikbuzz-six.vercel.app/status)
- API status JSON: [Render `/api/status`](https://krikbuzz-api-j1n8.onrender.com/api/status)
- WebSocket endpoint: `wss://krikbuzz-api-j1n8.onrender.com/ws?matchId=demo&since=0`

The web app is hosted on Vercel; API routes are hosted on Render. The API status JSON is under `/api/status`.

---

## Demo access and 60-second tour

No demo credentials need to be shared. On the home page choose **Demo Login** to receive a fan account token. It is not an admin account.

1. **Home / hero:** inspect the score, over, CRR/RRR, batter and bowler rows, recent delivery dots, momentum formula, and `Live · seq · ms` indicator. Initial data is server-rendered when the API responds.
2. **Feed:** view ordered deliveries, per-ball commentary, and any innings summary.
3. **Score:** compare the batting and bowling tables computed from ball records.
4. **Predict:** submit a bucket for the next unstarted over; the server locks the pick after that over begins. Scoring appears after the over completes.
5. **Chat:** send a normal message as the demo fan; the API applies rate limiting and moderation.
6. **Ask AI:** choose “Who is currently bowling?” or “Who is the top scorer?” and inspect the tool name and source-sequence chip.
7. **Status:** open `/status` to see API status, Redis state, simulator status, sequence, and WebSocket metrics.

## Feature checklist and implementation proof

| Brief item | Status / proof |
|---|---|
| Fan/admin auth | Implemented. Signup always creates a fan; admin seeded from environment. [auth routes](api/src/routes/auth.ts), [seed](api/src/db/seed.ts), [middleware](api/src/middleware/auth.ts) |
| Sequenced feed | Atomic Mongo counter increment and unique `{matchId, seq}` index. The `demo` simulator runs every 2.5 seconds by default, advances through both innings, then loops; Redis lock elects a leader when Redis is ready. [models](api/src/db/models.ts), [simulator](api/src/services/simulator.ts) |
| Replay and dedupe | WS buffers events during database replay and deduplicates by sequence. `since > 0` replays every later stored ball; `since=0` sends at most the latest 200. [hub](api/src/services/wsHub.ts) |
| Predictions / leaderboard | Per-over buckets, server lock, unique user/match/innings/over constraint, idempotent `10/3/0` scoring, WS leaderboard updates. The 3-point result is for either adjacent bucket, one level above or below the actual bucket. [routes](api/src/routes/predictions.ts), [scoring](api/src/services/predictions.ts) |
| Moderated chat | Authenticated posting; five messages per user per match per 10 seconds; regex checks plus an LLM classifier with a 2-second timeout and fail-open behavior. [route](api/src/routes/chat.ts), [moderation](api/src/services/moderation.ts) |
| Grounded Q&A | Seven fixed tools, Mongo queries/aggregations, prompt-injection guard, numeric check and templated fallback, source sequence range. [ask agent](api/src/services/askAgent.ts) |
| Commentary / summary | Async per-ball commentary with a template fallback; innings summary uses computed stats and validates generated numbers. Commentary itself has no numeric-output validator. [commentary](api/src/services/commentary.ts), [summary](api/src/services/inningsSummary.ts) |
| Mobile-first client | SSR initial data, scorecard, feed, predictions, chat, Ask AI, reconnect handling, local snapshot, PWA service worker, push controls, and voice input where supported. [home](web/src/app/page.tsx), [client](web/src/components/MatchCentreClient.tsx), [socket hook](web/src/lib/useMatchSocket.ts) |
| Product quality / accessibility | Responsive layouts, loading/empty/error states, tab roles, live announcements, and visible keyboard focus. Keyboard and screen-reader behaviour was checked manually; contrast has not had a formal audit. [client](web/src/components/MatchCentreClient.tsx), [focus styles](web/src/app/globals.css) |
| Status | Server-rendered `/status` page polls public `/api/status`; API reports Redis, simulator, sequence, WS counts and fan-out samples. [status page](web/src/app/status/page.tsx), [route](api/src/routes/status.ts) |

## Architecture

The API is TypeScript, Express, `ws`, Mongoose, ioredis, Zod, and compression. The web app uses Next.js 15, React 19, TypeScript, and Tailwind CSS. The API declares Node.js 20 and the web app declares Node.js 22 in [`api/package.json`](api/package.json) and [`web/package.json`](web/package.json).

```mermaid
flowchart LR
  Browser[Next.js web / PWA] -->|SSR + REST| API[Express API]
  Browser <-->|WS /ws| Hub[WebSocket hub]
  API --> Mongo[(MongoDB)]
  Sim[Demo simulator] -->|Atomic seq + ball| Mongo
  Sim -->|match events| Bus[Redis Pub/Sub]
  Bus --> Hub
  Hub -->|cross-instance fan-out| Hub2[Other API instance]
  Sim --> Queue[Async commentary queue]
  Queue --> LLM[Gemini / Groq / mock]
  LLM -->|text or template fallback| Mongo
  LLM -->|commentary event| Bus
  API --> Router[Ask Q&A tool router]
  Router -->|fixed tools| Mongo
  Router -->|numeric validation + source range| Browser
```

Each ball obtains a monotonic `seq` using Mongo `findOneAndUpdate` with `$inc`; the `{matchId, seq}` unique index prevents duplicate sequence records. The WS hub subscribes and buffers before replaying Mongo balls, then flushes buffered events while skipping any `seq` already sent and sends `ready`. Reconnect replay for a positive `since` is unbounded; a cold connection with `since=0` is capped at 200 balls.

Each API instance subscribes to Redis `match:<matchId>` channels and publishes local events there for cross-instance fan-out. The demo simulator renews `sim:lock:demo` with a TTL. If Redis is unavailable, the code falls back to local delivery and local limits; each process can consider itself simulator leader, so single-leader and cross-instance behavior are not guaranteed during an outage.

Q&A routes a question to one of seven fixed tools. Tools compute data from Mongo queries/aggregations; the LLM formats a response, and its numbers are checked against tool output before use. If the LLM router errors, heuristics are used; if formatting fails or numbers do not validate, a deterministic tool summary is returned. Commentary is generated asynchronously from one ball and falls back to a deterministic template on provider errors or empty text.

For the component responsibilities, data model, API surface, and trade-offs, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## API and WebSocket contract

All HTTP routes are under `/api`. Validation errors generally return `400`; unknown matches return `404`. Authenticated routes return `401` without valid credentials; admin-only routes return `403` for a fan.

| Method and path | Auth | Success and notable errors |
|---|---|---|
| `GET /api/health` | Public | `200` `{ "status": "ok" }` |
| `GET /api/status` | Public | `200` status, Redis, simulator, `lastSeq`, WS count and p50/p95 fan-out sample metrics |
| `POST /api/auth/signup` `{email,password,name}` | Public | `201` `{token,user}`; always `fan`; `400` invalid input, `409` duplicate email |
| `POST /api/auth/login` `{email,password}` | Public | `200` `{token,user}`; `400` invalid input, `401` invalid credentials, `429` rate limit |
| `POST /api/auth/demo` | Public | `200` fan `{token,user}` |
| `GET /api/matches` | Public | `200` matches with computed scoreboard |
| `GET /api/matches/:id/balls?since=&limit=` | Public | `200` `{ "balls": [...] }` with ordered balls after `since`; optional limit 1–500; `400` invalid query, `404` match |
| `GET /api/matches/:id/summary` | Public | `200` latest summary or `null` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | Fan/admin | `201`; `400` invalid input, `401`, `404`, `409` locked over or duplicate |
| `GET /api/matches/:id/predictions/me` | Fan/admin | `200` current-loop predictions; `401`, `404` |
| `GET /api/matches/:id/leaderboard` | Public | `200` leaderboard; `404` unknown match |
| `GET /api/matches/:id/chat` | Public | `200` latest 50 messages |
| `POST /api/matches/:id/chat` `{text}` | Fan/admin | `201`; `400`, `401`, `404`, `422` moderation, `429` rate limit |
| `POST /api/matches/:id/ask` `{question}` | Public | `200` `{ "answer": "...", "sources": [...], "toolUsed": "...", "validated": boolean }`; `400`, `404` |
| `POST /api/matches/:id/simulate` | Admin | `200` simulated ball; `400`, `401`, `403`, `404` |
| `GET /api/push/vapid-public-key`, `POST/DELETE /api/push/subscribe` | Public | VAPID state or subscription result; invalid subscription `400` |

WS connects to `/ws?matchId=<id>&since=<seq>`; `matchId` defaults to `demo`, `since` to `0`. Every ball event is JSON with `"type": "ball"` and an increasing integer `seq`. The hub sends `ready` with `{matchId,lastSeq}` after replay. Other events include `commentary` (`seq`,`text`), `chat` (`message`), `leaderboard` (`leaderboard`), and `innings_summary` (`summaryText`,`highlights`). Replay balls include `replayed: true`. Invalid `since` or unknown match closes with code `1008`; replay failure closes with `1011`. The server sends heartbeat pings every 25 seconds.

---

## Tests and measurements

API tests start disposable loopback Redis and refuse remote MongoDB targets unless `ALLOW_REMOTE_TEST=1` is explicitly set. The test runner appends `_test` to the configured MongoDB database name. With Atlas, opt in only when you intend to use that isolated test database:

```powershell
$env:ALLOW_REMOTE_TEST='1'
npm --prefix api test
```

All Redis keys and Pub/Sub channels are prefixed with `test:` in test mode. The commentary WebSocket contract waits for `ready` before simulating a ball and asserts against the returned sequence.

**Measured 23 December 2026:** API suite `9/9` files and `38/38` tests passed in `59.93s`. It used Atlas database `krikbuzz_test` and disposable loopback Redis. The 50-client load test delivered `250/250` frames with `0` missing; latency was min `4 ms`, p50 `11 ms`, p95 `17 ms`, max `18 ms`. Forced reconnect replayed seqs `12–15` contiguously. The exact output and run command are in [`docs/load-test-2026-12-23.txt`](docs/load-test-2026-12-23.txt).

To repeat the load test, use the same explicit Atlas test-database opt-in. The runner starts the API with the simulator disabled, uses disposable local Redis, shuts down both processes, and saves the output under `docs/load-test-<date>.txt`:

```powershell
$env:ALLOW_REMOTE_TEST='1'
npm --prefix api run load-test
```

---

## AI use

- **What AI helped with:** I used it to draft and refine API routes, WebSocket replay, the match UI, prediction and chat flows, and grounded Q&A.
- **What I decided:** I chose the product behaviour and architecture, including server-side role enforcement, replay ordering, and grounded numeric fallbacks.
- **How I verified it:** I checked authorization and replay behaviour in code and tests, ran the API suite (38/38) and isolated 50-client load test (250/250 frames), and manually tested deployment and reconnect behaviour. I found and fixed the issues below during those checks.

## What broke and how I fixed it

- The commentary WebSocket test failed because it shared Redis with live traffic. I added a `test:` key prefix and made the test wait for `ready`.
- After Wi-Fi returned, a stale closed socket left the page stuck reconnecting. I added socket teardown, capped jittered backoff, and reconnect triggers on network/visibility recovery (`b9719f2`).
- “Who is currently bowling?” was routed to the wrong Q&A tool because of the `rr` match. I corrected the word-boundary routing and checked the question in contract tests (`51d906c`).
- The first screen was empty while waiting for the socket. I added server-rendered initial match data and cache-backed loading (`9442f70`).
- My first Vercel deployment showed Offline / seq #0 because the public API/WS environment settings and CORS origin were wrong; I corrected the deployment settings.
- Builds in OneDrive failed with `.next` ENOENT and `.git/index.lock` errors; I cleared the generated build output and moved the project out of OneDrive.

## Failure handling

- **LLM unavailable:** commentary uses a template; Q&A uses heuristic routing on router errors and a deterministic tool summary when answer formatting fails or numeric validation rejects output. Summary generation uses computed fallback content.
- **Chat moderation unavailable:** keyword rules still run, then an LLM classifier has a 2-second timeout; LLM errors/timeouts fail open. This means moderation is less complete during provider outages.
- **Unanswerable Q&A:** prompt-injection patterns, unsupported questions, or missing tool data return “I don't have that in this match's data.” Numeric validation checks numbers, not every factual assertion.
- **Redis unavailable:** local fan-out and in-memory rate-limit fallbacks continue on an individual process; cross-instance delivery/limits and simulator single-leader behavior are not assured. `/api/status` reports Redis state.
- **Render free tier:** `render.yaml` selects the free plan. A host cold start can delay the first request. Cold start time on the free tier isn't measured.

## Known limitations and next steps

- A WS client connecting with `since=0` gets at most the latest 200 balls; later reconnects with a positive sequence replay all later balls from Mongo. Add a Redis replay ring buffer with a database fallback.
- WS sends do not implement per-client backpressure or a slow-client resync policy. Add bounded queues, disconnect/resync behavior, and reconnect admission limits.
- **Expected first bottlenecks at 100,000 fans:** per-instance CPU and socket write buffers are likely to saturate first; a reconnect storm would then increase MongoDB replay load, while slow clients can accumulate unsent data. This is a risk assessment, not a measured capacity result. Scale with more WS/API instances and Redis Pub/Sub, add a Redis replay ring buffer, retain jittered reconnect backoff with admission limits, and use bounded queues with disconnect/resync for slow clients.
- Redis failure can cause multiple simulator processes to run independently.

---

## Run locally

Requirements: Node.js/npm and a MongoDB database. Running the API locally also needs Redis; tests do not need a separately installed Redis service. Copy `.env.example` to `.env` at the repository root; the API loads that file. `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` default to the local API URLs in code. For different web values, provide them to the Next.js process/build environment.

```powershell
Copy-Item .env.example .env
npm ci --prefix api
npm ci --prefix web
# Terminal 1
npm --prefix api run dev
# Terminal 2
npm --prefix web run dev
# Test and build
npm --prefix api test
npm --prefix api run build
npm --prefix web run build
```

The test/load runners launch a disposable loopback Redis using the `redis-memory-server` development dependency (on Windows it may download its Memurai server binary); no Redis service needs to be installed for tests. The configured MongoDB database name gets a `_test` suffix. Never point tests or the load script at production data.

Environment variables are listed in [`.env.example`](.env.example): database/Redis URLs, API port and CORS, JWT and seeded account settings, LLM provider/keys, simulator interval, VAPID push keys, and the web API/WS URLs. Replace all placeholder credentials with private values; never commit them.

---

## Repository checks

`.env` is gitignored and has never been committed.
`.env.example` holds placeholders only.

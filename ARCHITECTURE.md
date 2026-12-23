# Krikbuzz Live — Architecture

## System overview

```mermaid
flowchart LR
  Browser[Next.js 15 web client / PWA] -->|SSR and REST| API[Express API]
  Browser <-->|WebSocket /ws| Hub[WebSocket hub]
  API --> Mongo[(MongoDB Atlas)]
  Sim[Demo simulator] -->|atomic sequence and ball| Mongo
  Sim -->|match events| Redis[Redis Pub/Sub]
  Redis --> Hub
  Hub -->|cross-instance fan-out| Hub2[Other API instance]
  Sim --> Queue[Async commentary]
  Queue --> LLM[Gemini / Groq / mock]
  LLM -->|commentary or template fallback| Mongo
  LLM -->|commentary event| Redis
  API --> Ask[Ask tool router]
  Ask -->|fixed MongoDB queries and aggregations| Mongo
  Ask -->|checked response and source range| Browser
```

The web client is Next.js 15, React, TypeScript, and Tailwind CSS. The API is Node.js 20, TypeScript, Express, `ws`, Mongoose, ioredis, Zod, and compression. MongoDB stores application records; Redis provides cross-instance pub/sub, rate-limit coordination, and the simulator lock. External LLM calls are used for commentary, Q&A response wording, and chat moderation. The API and web app are deployed separately (Render and Vercel).

## Data model

| Record | Purpose and key constraints |
|---|---|
| User | Email, password hash, name, and server-side `fan` or `admin` role; unique email. Signup creates a fan; admin is seeded from environment variables. |
| Match | Match id, teams, innings, loop number, target, status, and last sequence. The demo match id is `demo`. |
| Ball | Match id, sequence, loop/innings/over, legal-delivery flag, runs/extras/wicket, batter/bowler, and optional commentary. Unique `{matchId, seq}` index. |
| Counter | Atomic sequence source, incremented per match when a ball is created. |
| Prediction | User, match, innings, over, loop, bucket, and awarded points. Unique user/match/innings/over index. |
| MatchScore | Per-user aggregate points and exact/adjacent counts; unique match/user index. |
| ChatMessage | Match, user, display name, text, and creation time. |
| InningsSummary | Match, loop, innings, summary text, and computed highlights. |
| PushSubscription | Optional browser push endpoint and subscription keys. |

## Ball sequencing and real-time delivery

The simulator creates a ball by incrementing the Mongo counter atomically and writing the ball with that sequence. The unique `{matchId, seq}` index prevents duplicate sequence records. Scoreboard values are calculated from stored deliveries, counting legal balls for overs. The simulator defaults to one ball every 2,500 ms and advances through two innings before incrementing its loop number and continuing with higher sequence numbers.

Each WebSocket connection supplies `/ws?matchId=<id>&since=<seq>`. The hub registers for live events and buffers them while it queries MongoDB for balls after `since`; it sends replay in ascending sequence order, skips duplicates while flushing the buffer, then sends a `ready` event with the last sequence. Each ball event has `type: "ball"` and an integer `seq`. A connection with `since=0` is limited to the latest 200 balls; a reconnect with a positive sequence replays all later stored balls. Heartbeats are sent every 25 seconds.

API instances publish match events on Redis `match:<matchId>` channels and subscribe to those channels to fan events out to local WebSocket clients. The simulator renews `sim:lock:demo` with a TTL to coordinate leadership. In test mode Redis keys and channels use a `test:` prefix. If Redis is unavailable, the service falls back to local delivery and local rate limiting; cross-instance delivery and single simulator leadership are not guaranteed during an outage.

## AI data flow and safeguards

- **Commentary:** a background hook receives the created ball; commentary generation does not block the live feed. Provider errors or empty output use a deterministic template. Commentary output itself does not have a numeric-output validator.
- **Ask the match:** the question is routed to one of the fixed tools below. Tools query or aggregate stored match data. The LLM may phrase an answer from the tool result; numeric claims are checked against tool output. Invalid numbers or provider errors produce a deterministic tool summary. Unsupported questions and prompt-injection patterns receive a refusal. Source metadata identifies the sequence range used.
- **Chat moderation:** text passes English/Hinglish keyword checks and an LLM classifier with a two-second timeout. Classifier errors/timeouts fail open, so moderation is less complete when the LLM is unavailable.
- **Innings summary:** summary highlights are computed from stored ball data; generated output has a computed fallback.

The exact Q&A tool identifiers are `top_scorer`, `wickets_by_bowler`, `run_rate`, `over_runs`, `partnership`, `last_n_balls`, `match_summary`, and `UNANSWERABLE`.

## HTTP and WebSocket surface

All HTTP routes are under `/api`.

| Method | Path | Access / purpose |
|---|---|---|
| GET | `/api/health` | Public health check; returns `{ "status": "ok" }`. |
| GET | `/api/status` | Public operational status, Redis/simulator state, sequence, WebSocket counts and sampled fan-out latency. |
| POST | `/api/auth/signup` | Public signup with `{email,password,name}`; creates a fan. |
| POST | `/api/auth/login` | Public login with `{email,password}`. |
| POST | `/api/auth/demo` | Public one-click fan login. |
| GET | `/api/matches` | Public match list and computed scoreboards. |
| GET | `/api/matches/:id/balls?since=&limit=` | Public ordered ball feed; response `{ "balls": [...] }`. |
| GET | `/api/matches/:id/summary` | Public latest innings summary. |
| POST | `/api/matches/:id/predictions` | Authenticated fan/admin prediction `{innings,over,bucket}`. |
| GET | `/api/matches/:id/predictions/me` | Authenticated user's predictions. |
| GET | `/api/matches/:id/leaderboard` | Public match leaderboard. |
| GET | `/api/matches/:id/chat` | Public latest chat messages. |
| POST | `/api/matches/:id/chat` | Authenticated message `{text}`; rate limited and moderated. |
| POST | `/api/matches/:id/ask` | Public question `{question}`; response includes `{answer,sources,toolUsed,validated}`. |
| POST | `/api/matches/:id/simulate` | Admin-only manual simulation. |
| GET | `/api/push/vapid-public-key` | Public VAPID public-key state. |
| POST / DELETE | `/api/push/subscribe` | Create or remove a push subscription. |

Authentication uses bearer tokens. Signup assigns `fan`; admin authorization is checked server-side. Common responses include `400` for invalid input, `401` for missing/invalid authentication, `403` for a fan on admin-only actions, `404` for an unknown match, `409` for duplicate/locked predictions, `422` for moderated chat, and `429` for rate limits.

The WebSocket endpoint is `/ws?matchId=<id>&since=<seq>` (defaults: `demo`, `0`). It emits `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary`, and `ready` JSON events. Invalid sequence or unknown match closes with `1008`; replay failure closes with `1011`.

## Prediction and chat rules

Predictions are made for the next over using buckets `0-5`, `6-10`, or `11+`. The server rejects a pick after the over starts and the unique index enforces one prediction per user/match/innings/over. Scoring is idempotent: 10 points for the exact bucket, 3 for either adjacent bucket, and 0 otherwise. The leaderboard is sent over WebSocket.

Chat is scoped by match and authenticated user. The rate limit is five messages per user per match in ten seconds. Moderation blocks flagged content with HTTP `422` when the configured checks identify it.

## Trade-offs and next steps

- A cold connection at `since=0` receives at most 200 recent balls; reconnect replay after a positive sequence reads all missing balls from MongoDB. Add a Redis replay ring buffer with Mongo fallback.
- There is no per-client WebSocket backpressure or slow-client resync policy. Add bounded send queues, disconnect/resync behavior, and reconnect admission limits.
- Redis outage fallback is process-local; it cannot guarantee cross-instance fan-out, global rate limits, or one simulator leader.
- The 50-client local load test is not a 100,000-fan capacity result. At that scale, per-instance CPU and socket buffers, MongoDB replay during reconnect storms, and slow clients are expected risks. Validate with staged capacity tests, then scale WS/API instances and Mongo/Redis based on measurements.
- API and web are separate origins. A single-origin deployment is not currently claimed.

Implementation references: [API source](api/src), [web source](web/src), [API tests](api/tests), [load-test output](docs/load-test-2026-12-23.txt), and [setup and test instructions](README.md).

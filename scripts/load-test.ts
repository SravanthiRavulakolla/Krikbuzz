import path from 'path';
import dotenv from '../api/node_modules/dotenv';
import WebSocket from '../api/node_modules/ws';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const API_URL = (process.env.LOAD_TEST_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const WS_URL = (process.env.LOAD_TEST_WS_URL || process.env.NEXT_PUBLIC_WS_URL || API_URL.replace(/^http/i, 'ws')).replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'KrikbuzzAdmin!2026';
const CLIENT_COUNT = Number(process.env.LOAD_TEST_CLIENTS || 50);
const BALL_COUNT = Number(process.env.LOAD_TEST_BALLS || 5);

interface BallEvent {
  type: string;
  seq: number;
  publishedAtMs?: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function loginAdmin(): Promise<string> {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Admin login failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { token: string };
  return data.token;
}

async function getCurrentLastSeq(): Promise<number> {
  const res = await fetch(`${API_URL}/api/matches`);
  const data = (await res.json()) as { matches: Array<{ id: string; lastSeq: number }> };
  const demo = data.matches.find((m) => m.id === 'demo');
  return demo?.lastSeq ?? 0;
}

async function simulateBall(token: string): Promise<number> {
  const res = await fetch(`${API_URL}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(`Simulate failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { ball: { seq: number } };
  return data.ball.seq;
}

function openClient(since: number): Promise<{
  ws: WebSocket;
  balls: Array<{ seq: number; latencyMs: number }>;
}> {
  return new Promise((resolve, reject) => {
    const balls: Array<{ seq: number; latencyMs: number }> = [];
    const seen = new Set<number>();
    const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${since}`);
    let ready = false;

    const timeout = setTimeout(() => {
      if (!ready) reject(new Error('WS ready timeout'));
    }, 10000);

    ws.on('message', (raw) => {
      const receivedAt = Date.now();
      const msg = JSON.parse(raw.toString()) as BallEvent;
      if (msg.type === 'ready' && !ready) {
        ready = true;
        clearTimeout(timeout);
        resolve({ ws, balls });
        return;
      }
      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        if (seen.has(msg.seq)) return;
        seen.add(msg.seq);
        const latencyMs =
          typeof msg.publishedAtMs === 'number'
            ? Math.max(0, receivedAt - msg.publishedAtMs)
            : 0;
        balls.push({ seq: msg.seq, latencyMs });
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

async function main() {
  console.log(`Connecting ${CLIENT_COUNT} WebSocket clients to ${WS_URL}...`);
  const token = await loginAdmin();
  const baseSeq = await getCurrentLastSeq();

  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => openClient(baseSeq))
  );
  console.log(`All ${clients.length} clients ready (baseSeq=${baseSeq}).`);

  const targetSeqs: number[] = [];
  for (let i = 0; i < BALL_COUNT; i++) {
    const seq = await simulateBall(token);
    targetSeqs.push(seq);
    await new Promise((r) => setTimeout(r, 150));
  }

  const maxTargetSeq = targetSeqs[targetSeqs.length - 1];
  const waitDeadline = Date.now() + 8000;
  while (Date.now() < waitDeadline) {
    const allDone = clients.every((c) =>
      targetSeqs.every((s) => c.balls.some((b) => b.seq === s))
    );
    if (allDone) break;
    await new Promise((r) => setTimeout(r, 50));
  }

  const latencies: number[] = [];
  let missingCount = 0;
  for (const c of clients) {
    for (const seq of targetSeqs) {
      const found = c.balls.find((b) => b.seq === seq);
      if (!found) {
        missingCount += 1;
      } else {
        latencies.push(found.latencyMs);
      }
    }
  }

  latencies.sort((a, b) => a - b);
  console.log('\n--- 50-Client Fan-out Results ---');
  console.log(`Clients: ${CLIENT_COUNT}, Balls tested: ${BALL_COUNT} (${targetSeqs.join(', ')})`);
  console.log(`Delivered frames: ${latencies.length}/${CLIENT_COUNT * BALL_COUNT}, Missing: ${missingCount}`);
  console.log(
    `Latency ms -> min: ${latencies[0] ?? 0}, p50: ${percentile(latencies, 50)}, p95: ${percentile(
      latencies,
      95
    )}, max: ${latencies[latencies.length - 1] ?? 0}`
  );

  // Forced reconnect with gap test
  console.log('\nTesting forced reconnect with 3-ball gap...');
  clients[0].ws.close();
  const gapStartSeq = maxTargetSeq;
  const gapSeqs: number[] = [];
  for (let i = 0; i < 3; i++) {
    gapSeqs.push(await simulateBall(token));
  }

  const reconnected = await openClient(gapStartSeq);
  const liveAfterSeq = await simulateBall(token);
  const expectedGapAndLive = [...gapSeqs, liveAfterSeq];

  const gapDeadline = Date.now() + 5000;
  while (
    !expectedGapAndLive.every((s) => reconnected.balls.some((b) => b.seq === s)) &&
    Date.now() < gapDeadline
  ) {
    await new Promise((r) => setTimeout(r, 30));
  }

  const receivedSeqs = reconnected.balls
    .filter((b) => b.seq > gapStartSeq && b.seq <= liveAfterSeq)
    .map((b) => b.seq);

  const isContiguous =
    receivedSeqs.length === liveAfterSeq - gapStartSeq &&
    receivedSeqs.every((s, idx) => s === gapStartSeq + 1 + idx);
  const gapMatch =
    isContiguous && expectedGapAndLive.every((s) => receivedSeqs.includes(s));

  console.log(`Triggered seqs after #${gapStartSeq}: [${expectedGapAndLive.join(', ')}]`);
  console.log(`Received contiguous seqs (#${gapStartSeq + 1}..#${liveAfterSeq}): [${receivedSeqs.join(', ')}]`);
  console.log(`Lossless reconnect passed: ${gapMatch}`);

  reconnected.ws.close();
  for (const c of clients.slice(1)) {
    c.ws.close();
  }

  if (missingCount > 0 || !gapMatch) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});

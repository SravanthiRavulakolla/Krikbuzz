import http from 'http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app';
import { connectMongo, disconnectMongo } from '../src/db/connection';
import { BallModel, CounterModel, MatchModel, UserModel } from '../src/db/models';
import { closeRedis, getRedis } from '../src/db/redis';
import { ensureSeedData } from '../src/db/seed';
import { simulateSingleBall } from '../src/services/simulator';
import { wsHub } from '../src/services/wsHub';

const app = createApp();
let server: http.Server;
let port = 0;

interface BallMsg {
  type: string;
  seq: number;
  receivedAtMs?: number;
  [key: string]: unknown;
}

function connectWs(url: string): Promise<{ ws: WebSocket; messages: BallMsg[] }> {
  return new Promise((resolve, reject) => {
    const messages: BallMsg[] = [];
    const ws = new WebSocket(url);
    let resolved = false;
    ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString()) as BallMsg;
        parsed.receivedAtMs = Date.now();
        messages.push(parsed);
        if (!resolved && parsed.type === 'ready') {
          resolved = true;
          resolve({ ws, messages });
        }
      } catch {
        // ignore non-json
      }
    });
    ws.on('error', reject);
  });
}

async function waitForCount(arr: unknown[], target: number, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (arr.length < target) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${target} messages, got ${arr.length}`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe('Milestone B WebSocket hub & lossless replay tests', () => {
  beforeAll(async () => {
    await connectMongo();
    await Promise.all([
      UserModel.deleteMany({}),
      MatchModel.deleteMany({}),
      BallModel.deleteMany({}),
      CounterModel.deleteMany({}),
    ]);
    await ensureSeedData();
    getRedis();

    server = http.createServer(app);
    wsHub.attach(server);
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await wsHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedis();
    await disconnectMongo();
  });

  it('fans out live balls over WS in under 1s with type:ball and increasing seq', async () => {
    const { ws, messages } = await connectWs(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);

    await simulateSingleBall('demo', { runsBat: 4 });
    await simulateSingleBall('demo', { runsBat: 1 });
    const start = Date.now();
    while (messages.filter((m) => m.type === 'ball').length < 2 && Date.now() - start < 4000) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const ballMsgs = messages.filter((m) => m.type === 'ball');
    expect(ballMsgs).toHaveLength(2);
    expect(ballMsgs[0].seq).toBe(1);
    expect(ballMsgs[1].seq).toBe(2);
    // Each ball's publish-to-client fan-out latency must be < 1000ms
    for (const msg of ballMsgs) {
      const publishedAt = Number(msg.publishedAtMs);
      const receivedAt = Number(msg.receivedAtMs);
      expect(Number.isFinite(publishedAt)).toBe(true);
      expect(receivedAt - publishedAt).toBeLessThan(1000);
    }

    ws.close();
  });

  it('replays missed balls on reconnect in exact order with no gaps or duplicates', async () => {
    // Simulate 3 balls while client is disconnected (seq 3, 4, 5)
    await simulateSingleBall('demo', { runsBat: 2 });
    await simulateSingleBall('demo', { runsBat: 6 });
    await simulateSingleBall('demo', { wicket: true });

    // Reconnect with since=2
    const { ws, messages } = await connectWs(`ws://127.0.0.1:${port}/ws?matchId=demo&since=2`);

    // Immediately fire another live ball (seq 6) during/right after replay
    await simulateSingleBall('demo', { runsBat: 1 });
    const start = Date.now();
    while (messages.filter((m) => m.type === 'ball').length < 4 && Date.now() - start < 4000) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const ballSeqs = messages.filter((m) => m.type === 'ball').map((m) => m.seq);
    expect(ballSeqs).toEqual([3, 4, 5, 6]);

    ws.close();
  });

  it('GET /api/status exposes live WS metrics, lastSeq, and simulator state', async () => {
    const res = await request(app).get('/api/status');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.lastSeq).toBe(6);
    expect(res.body.ws).toHaveProperty('p50LatencyMs');
    expect(res.body.ws).toHaveProperty('p95LatencyMs');
    expect(res.body.simulator).toHaveProperty('instanceId');
  });
});

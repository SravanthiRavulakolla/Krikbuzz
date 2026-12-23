import http from 'http';
import Redis from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { connectMongo, disconnectMongo } from '../src/db/connection';
import {
  BallModel,
  CounterModel,
  InningsSummaryModel,
  MatchModel,
  PushSubscriptionModel,
  UserModel,
} from '../src/db/models';
import { closeRedis } from '../src/db/redis';
import { ensureSeedData } from '../src/db/seed';
import { generateInningsSummary } from '../src/services/inningsSummary';
import { simulateSingleBall } from '../src/services/simulator';
import { WsHub } from '../src/services/wsHub';

function makeRedis(name: string) {
  const isTls = env.REDIS_URL.startsWith('rediss://');
  return new Redis(env.REDIS_URL, {
    connectionName: name,
    tls: isTls ? {} : undefined,
    maxRetriesPerRequest: 3,
    enableReadyCheck: false,
  });
}

describe('Milestone F: G1 two-instance Redis pub/sub, G2 innings summary & Web Push', () => {
  const appA = createApp();
  const appB = createApp();
  let serverA: http.Server;
  let serverB: http.Server;
  let portB = 0;

  let pubA: Redis;
  let subA: Redis;
  let pubB: Redis;
  let subB: Redis;
  let hubA: WsHub;
  let hubB: WsHub;

  beforeAll(async () => {
    await connectMongo();
    await Promise.all([
      UserModel.deleteMany({}),
      MatchModel.deleteMany({}),
      BallModel.deleteMany({}),
      CounterModel.deleteMany({}),
      InningsSummaryModel.deleteMany({}),
      PushSubscriptionModel.deleteMany({}),
    ]);
    await ensureSeedData();

    pubA = makeRedis('pubA');
    subA = makeRedis('subA');
    pubB = makeRedis('pubB');
    subB = makeRedis('subB');

    await Promise.all([
      new Promise<void>((r) => pubA.once('ready', r)),
      new Promise<void>((r) => subA.once('ready', r)),
      new Promise<void>((r) => pubB.once('ready', r)),
      new Promise<void>((r) => subB.once('ready', r)),
    ]);

    hubA = new WsHub(pubA, subA, true);
    hubB = new WsHub(pubB, subB, false);

    serverA = http.createServer(appA);
    serverB = http.createServer(appB);
    hubA.attach(serverA);
    hubB.attach(serverB);

    await Promise.all([
      new Promise<void>((r) => serverA.listen(0, r)),
      new Promise<void>((r) =>
        serverB.listen(0, () => {
          const addr = serverB.address();
          portB = typeof addr === 'object' && addr ? addr.port : 0;
          r();
        })
      ),
    ]);
  });

  afterAll(async () => {
    await hubA.close();
    await hubB.close();
    await new Promise<void>((r) => serverA.close(() => r()));
    await new Promise<void>((r) => serverB.close(() => r()));
    await Promise.all([
      pubA.quit().catch(() => {}),
      subA.quit().catch(() => {}),
      pubB.quit().catch(() => {}),
      subB.quit().catch(() => {}),
    ]);
    await closeRedis();
    await disconnectMongo();
  });

  it('G1: fans out ball published on Instance A to WS client on Instance B via Redis pub/sub', async () => {
    const received: Array<{ type: string; seq?: number }> = [];
    const ws = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo&since=0`);

    await new Promise<void>((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        received.push(msg);
        if (msg.type === 'ready') resolve();
      });
      ws.on('error', reject);
    });

    const channels = await pubA.pubsub('CHANNELS', 'test:match:demo');
    expect(channels).toContain('test:match:demo');

    await simulateSingleBall('demo', { runsBat: 6 });

    const start = Date.now();
    while (!received.some((m) => m.type === 'ball' && m.seq === 1) && Date.now() - start < 4000) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const ball = received.find((m) => m.type === 'ball' && m.seq === 1);
    expect(ball).toBeTruthy();
    ws.close();
  });

  it('G2: generates AI innings summary with 3 computed highlights', async () => {
    await simulateSingleBall('demo', { runsBat: 4 });
    await simulateSingleBall('demo', { wicket: true });

    const summary = await generateInningsSummary({
      matchId: 'demo',
      loopNumber: 1,
      innings: 1,
    });
    expect(summary).toBeTruthy();
    expect(summary!.highlights).toHaveLength(3);
    expect(summary!.summaryText).toContain('10/1');

    const res = await request(appB).get('/api/matches/demo/summary');
    expect(res.status).toBe(200);
    expect(res.body.summary.highlights).toHaveLength(3);
  });

  it('Bonus Web Push: exposes VAPID public key and registers push subscriptions', async () => {
    const keyRes = await request(appA).get('/api/push/vapid-public-key');
    expect(keyRes.status).toBe(200);
    expect(keyRes.body.enabled).toBe(true);
    expect(typeof keyRes.body.publicKey).toBe('string');

    const subRes = await request(appA)
      .post('/api/push/subscribe')
      .send({
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint-1',
        keys: { p256dh: 'test-p256dh', auth: 'test-auth' },
      });
    expect(subRes.status).toBe(201);
    expect(subRes.body.subscribed).toBe(true);
  });
});

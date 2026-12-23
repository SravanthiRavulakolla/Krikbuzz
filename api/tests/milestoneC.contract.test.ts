import http from 'http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { connectMongo, disconnectMongo } from '../src/db/connection';
import {
  BallModel,
  ChatMessageModel,
  CounterModel,
  MatchModel,
  MatchScoreModel,
  PredictionModel,
  UserModel,
} from '../src/db/models';
import { closeRedis, getRedis } from '../src/db/redis';
import { ensureSeedData } from '../src/db/seed';
import { LLMProvider, MockLLMProvider, setLLMProviderForTest } from '../src/services/llm/provider';
import { scoreOverPredictions } from '../src/services/predictions';
import { wsHub } from '../src/services/wsHub';

const app = createApp();
let server: http.Server;
let port = 0;

describe('Milestone C predictions, chat & commentary contract tests', () => {
  let fanToken = '';
  let fanUserId = '';
  let adminToken = '';

  beforeAll(async () => {
    await connectMongo();
    await Promise.all([
      UserModel.deleteMany({}),
      MatchModel.deleteMany({}),
      BallModel.deleteMany({}),
      CounterModel.deleteMany({}),
      PredictionModel.deleteMany({}),
      MatchScoreModel.deleteMany({}),
      ChatMessageModel.deleteMany({}),
    ]);
    await ensureSeedData();
    const redis = getRedis();
    // Clear any leftover rate-limit keys for clean run
    const keys = await redis.keys('test:chat:rl:demo:*').catch(() => []);
    if (keys.length > 0) await redis.del(...keys);

    server = http.createServer(app);
    wsHub.attach(server);
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });

    const signupRes = await request(app).post('/api/auth/signup').send({
      email: 'predictor@krikbuzz.live',
      password: 'Password123!',
      name: 'Predictor Fan',
    });
    fanToken = signupRes.body.token;
    fanUserId = signupRes.body.user.id;

    const adminRes = await request(app).post('/api/auth/login').send({
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
    adminToken = adminRes.body.token;
  });

  afterAll(async () => {
    setLLMProviderForTest(null);
    await wsHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedis();
    await disconnectMongo();
  });

  it('accepts prediction before over starts, rejects duplicate (409), scores idempotently, and updates leaderboard', async () => {
    // Predict over 1 before any ball is bowled
    const predRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(predRes.status).toBe(201);

    // Duplicate prediction -> 409
    const dupRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(dupRes.status).toBe(409);

    // Simulate 1 ball in over 1 -> over 1 is now locked for another user
    await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 4 });

    const fan2 = await request(app).post('/api/auth/signup').send({
      email: 'latefan@krikbuzz.live',
      password: 'Password123!',
      name: 'Late Fan',
    });
    const lateRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2.body.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(lateRes.status).toBe(409);

    // Complete over 1 with 5 more legal balls totaling 4 + 1 + 1 + 0 + 2 + 0 = 8 runs -> bucket 6-10 (exact 10 pts)
    const runsToBowl = [1, 1, 0, 2, 0];
    for (const r of runsToBowl) {
      await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ runsBat: r });
    }

    // Call scoreOverPredictions a second time to verify idempotency
    await scoreOverPredictions({ matchId: 'demo', loopNumber: 1, innings: 1, over: 1 });

    const lbRes = await request(app).get('/api/matches/demo/leaderboard');
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.leaderboard).toHaveLength(1);
    expect(lbRes.body.leaderboard[0].userId).toBe(fanUserId);
    expect(lbRes.body.leaderboard[0].points).toBe(10);
  });

  it('pushes async commentary over WS without blocking ball delivery', async () => {
    const events: Array<{ type: string; seq?: number; text?: string }> = [];
    const matches = await request(app).get('/api/matches');
    const since = matches.body.matches.find((match: { id: string }) => match.id === 'demo')?.lastSeq;
    expect(Number.isInteger(since)).toBe(true);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${since}`);
    const ready = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('WS ready timeout')), 4000);
      ws.on('message', (data) => {
        const event = JSON.parse(data.toString()) as { type: string; seq?: number; text?: string };
        events.push(event);
        if (event.type === 'ready') {
          clearTimeout(timeout);
          resolve();
        }
      });
      ws.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
    await ready;

    const simulated = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 6 });
    expect(simulated.status).toBe(200);
    const seq = simulated.body.ball.seq as number;

    const start = Date.now();
    while (
      (!events.some((e) => e.type === 'ball' && e.seq === seq) ||
        !events.some((e) => e.type === 'commentary' && e.seq === seq)) &&
      Date.now() - start < 4000
    ) {
      await new Promise((r) => setTimeout(r, 30));
    }

    const ballEvt = events.find((e) => e.type === 'ball' && e.seq === seq);
    const commEvt = events.find((e) => e.type === 'commentary' && e.seq === seq);
    expect(ballEvt).toBeTruthy();
    expect(commEvt).toBeTruthy();
    expect(typeof commEvt?.text).toBe('string');

    ws.close();
  });

  it('enforces chat moderation (422), fail-open on LLM timeout, and 5/10s rate limit (429)', async () => {
    // Layer 1 Hinglish/English block -> 422
    const bad1 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'ye kya chutiya shot tha' });
    expect(bad1.status).toBe(422);

    // Layer 2 LLM block -> 422
    const bad2 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'you are worthless garbage' });
    expect(bad2.status).toBe(422);

    // Fail-open when LLM errors/times out
    const failingLlm: LLMProvider = {
      name: 'failing',
      async generateText() {
        throw new Error('timeout');
      },
    };
    setLLMProviderForTest(failingLlm);
    const failOpenRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Come on India!' });
    expect(failOpenRes.status).toBe(201);

    // Restore mock LLM and test 5/10s rate limit with a dedicated fan user
    setLLMProviderForTest(new MockLLMProvider());
    const rlFan = await request(app).post('/api/auth/signup').send({
      email: 'rlfan@krikbuzz.live',
      password: 'Password123!',
      name: 'Rate Limit Fan',
    });
    const rlToken = rlFan.body.token;

    for (let i = 0; i < 5; i++) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${rlToken}`)
        .send({ text: `Cheer ${i}` });
      expect(ok.status).toBe(201);
    }

    const rateLimited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${rlToken}`)
      .send({ text: '6th message' });
    expect(rateLimited.status).toBe(429);
  });
});

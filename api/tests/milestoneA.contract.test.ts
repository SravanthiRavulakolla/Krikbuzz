import http from 'http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { connectMongo, disconnectMongo, ensureBallIndexes } from '../src/db/connection';
import {
  BallModel,
  CounterModel,
  MatchModel,
  UserModel,
} from '../src/db/models';
import { closeRedis } from '../src/db/redis';
import { ensureSeedData } from '../src/db/seed';
import { createFrontendProxyHandler } from '../src/services/frontendProxy';

const app = createApp();

describe('Milestone A contract tests', () => {
  let fanToken = '';
  let adminToken = '';

  beforeAll(async () => {
    await connectMongo();
    await Promise.all([
      UserModel.deleteMany({}),
      MatchModel.deleteMany({}),
      BallModel.deleteMany({}),
      CounterModel.deleteMany({}),
    ]);
    await ensureSeedData();
  });

  afterAll(async () => {
    await closeRedis();
    await disconnectMongo();
  });

  it('GET /api/health returns {"status":"ok"}', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('CORS allows configured CORS_ORIGIN and rejects unconfigured origins', async () => {
    const allowedOrigin = env.CORS_ORIGIN.split(',')[0].trim().replace(/\/+$/, '');
    const okRes = await request(app).get('/api/health').set('Origin', allowedOrigin);
    expect(okRes.headers['access-control-allow-origin']).toBe(allowedOrigin);

    const blockedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example.com');
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('POST /api/auth/signup ignores role in body and enforces fan role', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      email: 'testfan@krikbuzz.live',
      password: 'Password123!',
      name: 'Test Fan',
      role: 'admin', // Attempt privilege escalation
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user.email).toBe('testfan@krikbuzz.live');
    fanToken = res.body.token;
  });

  it('POST /api/auth/login logs in seeded admin and fan', async () => {
    const adminRes = await request(app).post('/api/auth/login').send({
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.user.role).toBe('admin');
    adminToken = adminRes.body.token;

    const fanRes = await request(app).post('/api/auth/login').send({
      email: 'testfan@krikbuzz.live',
      password: 'Password123!',
    });
    expect(fanRes.status).toBe(200);
    expect(fanRes.body.user.role).toBe('fan');
  });

  it('POST /api/matches/:id/simulate enforces 401 without token, 403 for fan, 200 for admin', async () => {
    const noAuth = await request(app).post('/api/matches/demo/simulate').send({});
    expect(noAuth.status).toBe(401);

    const fanAuth = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({});
    expect(fanAuth.status).toBe(403);

    const adminAuth1 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 4, extraType: 'none', wicket: false });
    expect(adminAuth1.status).toBe(200);
    expect(adminAuth1.body.ball.seq).toBe(1);

    const adminAuth2 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 6, extraType: 'none', wicket: false });
    expect(adminAuth2.status).toBe(200);
    expect(adminAuth2.body.ball.seq).toBe(2);
    expect(adminAuth2.body.scoreboard.runs).toBe(10);
  });

  it('GET /api/matches and GET /api/matches/:id/balls?since=&limit= return ordered balls with no-store and {matchId, seq} index', async () => {
    const hasIndex = await ensureBallIndexes();
    expect(hasIndex).toBe(true);

    const matchesRes = await request(app).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.headers['cache-control']).toBe('no-store');
    expect(matchesRes.body.matches.length).toBeGreaterThanOrEqual(1);
    const demo = matchesRes.body.matches.find((m: { id: string }) => m.id === 'demo');
    expect(demo).toBeTruthy();
    expect(demo.scoreboard.runs).toBe(10);

    const ballsRes = await request(app).get('/api/matches/demo/balls?since=1');
    expect(ballsRes.status).toBe(200);
    expect(ballsRes.headers['cache-control']).toBe('no-store');
    expect(ballsRes.body.balls).toHaveLength(1);
    expect(ballsRes.body.balls[0].seq).toBe(2);

    const limitedRes = await request(app).get('/api/matches/demo/balls?since=0&limit=1');
    expect(limitedRes.status).toBe(200);
    expect(limitedRes.body.balls).toHaveLength(1);
    expect(limitedRes.body.balls[0].seq).toBe(2);
  });

  it('GET /api/matches/:id/balls?since=0 returns all balls with no 200-ball cap when limit is omitted', async () => {
    const matchId = 'uncapped-test';
    await MatchModel.create({
      _id: matchId,
      title: 'Uncapped Replay Test',
      teamA: 'A',
      teamB: 'B',
      oversLimit: 50,
      status: 'live',
      currentInnings: 1,
      loopNumber: 1,
      lastSeq: 205,
    });
    const docs = Array.from({ length: 205 }, (_, i) => ({
      matchId,
      seq: i + 1,
      loopNumber: 1,
      innings: 1,
      over: Math.floor(i / 6) + 1,
      ballInOver: (i % 6) + 1,
      legal: true,
      runsBat: 1,
      extras: 0,
      extraType: 'none' as const,
      wicket: false,
      batter: 'A',
      bowler: 'B',
      nonStriker: 'C',
    }));
    await BallModel.insertMany(docs);

    const res = await request(app).get(`/api/matches/${matchId}/balls?since=0`);
    expect(res.status).toBe(200);
    expect(res.body.balls).toHaveLength(205);
    expect(res.body.balls[0].seq).toBe(1);
    expect(res.body.balls[204].seq).toBe(205);

    await BallModel.deleteMany({ matchId });
    await MatchModel.deleteOne({ _id: matchId });
  });

  it('frontend proxy forwards non-API requests and prevents proxy loops', async () => {
    const upstream = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body>Mock Next.js UI</body></html>');
    });
    await new Promise<void>((r) => upstream.listen(0, r));
    const addr = upstream.address();
    const upstreamPort = typeof addr === 'object' && addr ? addr.port : 0;

    const proxyApp = (await import('express')).default();
    proxyApp.get(/^(?!\/api(?:\/|$)|\/ws(?:\/|$)).*/, createFrontendProxyHandler(`http://127.0.0.1:${upstreamPort}`));

    const okRes = await request(proxyApp).get('/');
    expect(okRes.status).toBe(200);
    expect(okRes.text).toContain('Mock Next.js UI');

    const loopRes = await request(proxyApp).get('/').set('x-krikbuzz-proxy', '1');
    expect(loopRes.status).toBe(508);

    await new Promise<void>((r) => upstream.close(() => r()));
  });
});

import { Router } from 'express';
import { MatchModel } from '../db/models';
import { getRedis } from '../db/redis';
import { demoSimulator } from '../services/simulator';
import { wsHub } from '../services/wsHub';

export const statusRouter = Router();

statusRouter.get('/status', async (_req, res) => {
  const demoMatch = await MatchModel.findById('demo').lean();
  let redisStatus = 'disconnected';
  try {
    redisStatus = getRedis().status;
  } catch {
    redisStatus = 'error';
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    pid: process.pid,
    redisStatus,
    lastSeq: demoMatch?.lastSeq ?? 0,
    loopNumber: demoMatch?.loopNumber ?? 1,
    currentInnings: demoMatch?.currentInnings ?? 1,
    ws: wsHub.getMetrics(),
    simulator: demoSimulator.getState(),
  });
});

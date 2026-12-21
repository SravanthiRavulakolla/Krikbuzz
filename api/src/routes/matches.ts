import { Router } from 'express';
import { z } from 'zod';
import { BallModel, InningsSummaryModel, MatchModel } from '../db/models';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { computeScoreboard } from '../services/scoreboard';
import { simulateSingleBall } from '../services/simulator';

export const matchesRouter = Router();

matchesRouter.get('/', async (_req, res) => {
  const matches = await MatchModel.find({}).sort({ createdAt: 1 }).lean();
  const enriched = await Promise.all(
    matches.map(async (m) => {
      const balls = await BallModel.find({
        matchId: m._id,
        loopNumber: m.loopNumber,
        innings: m.currentInnings,
      })
        .sort({ seq: 1 })
        .lean();

      const scoreboard = computeScoreboard(balls, {
        innings: m.currentInnings,
        oversLimit: m.oversLimit,
        targetRuns: m.targetRuns,
      });

      return {
        id: m._id,
        title: m.title,
        teamA: m.teamA,
        teamB: m.teamB,
        oversLimit: m.oversLimit,
        status: m.status,
        currentInnings: m.currentInnings,
        loopNumber: m.loopNumber,
        targetRuns: m.targetRuns,
        lastSeq: m.lastSeq,
        scoreboard,
      };
    })
  );

  res.setHeader('Cache-Control', 'no-store');
  res.json({ matches: enriched });
});

matchesRouter.get('/:id/balls', async (req, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const sinceRaw = req.query.since;
  let since = 0;
  if (sinceRaw !== undefined) {
    const parsed = Number(sinceRaw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      res.status(400).json({ error: 'Invalid since query parameter' });
      return;
    }
    since = parsed;
  }

  const limitRaw = req.query.limit;
  let limit: number | null = null;
  if (limitRaw !== undefined) {
    const parsedLimit = Number(limitRaw);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
      res.status(400).json({ error: 'Invalid limit query parameter (1-500)' });
      return;
    }
    limit = parsedLimit;
  }

  let balls;
  if (limit !== null) {
    const desc = await BallModel.find({
      matchId,
      seq: { $gt: since },
    })
      .sort({ seq: -1 })
      .limit(limit)
      .lean();
    balls = desc.reverse();
  } else {
    balls = await BallModel.find({
      matchId,
      seq: { $gt: since },
    })
      .sort({ seq: 1 })
      .lean();
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({ balls });
});

const simulateBodySchema = z
  .object({
    runsBat: z.number().int().min(0).max(6).optional(),
    extras: z.number().int().min(0).max(5).optional(),
    extraType: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']).optional(),
    wicket: z.boolean().optional(),
    wicketType: z.string().max(40).nullable().optional(),
    legal: z.boolean().optional(),
  })
  .optional();

matchesRouter.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const parsed = simulateBodySchema.safeParse(
    req.body && Object.keys(req.body).length > 0 ? req.body : undefined
  );
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid simulate payload', details: parsed.error.flatten() });
    return;
  }

  const result = await simulateSingleBall(matchId, parsed.data);
  res.json(result);
});

matchesRouter.get('/:id/summary', async (req, res) => {
  const matchId = String(req.params.id);
  const summary = await InningsSummaryModel.findOne({ matchId })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ summary: summary ?? null });
});

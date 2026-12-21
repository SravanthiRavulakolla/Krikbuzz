import { Router } from 'express';
import { z } from 'zod';
import { MatchModel, PredictionModel } from '../db/models';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { getLeaderboard, isOverLocked } from '../services/predictions';

export const predictionsRouter = Router();

const predictionBodySchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

predictionsRouter.post(
  '/:id/predictions',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const matchId = String(req.params.id);
    const parsed = predictionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid prediction payload', details: parsed.error.flatten() });
      return;
    }

    const match = await MatchModel.findById(matchId).lean();
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const { innings, over, bucket } = parsed.data;
    if (over > match.oversLimit) {
      res.status(400).json({ error: `Over must be between 1 and ${match.oversLimit}` });
      return;
    }

    const lock = await isOverLocked({
      matchId,
      loopNumber: match.loopNumber,
      currentInnings: match.currentInnings,
      innings,
      over,
    });
    if (lock.locked) {
      res.status(409).json({ error: lock.reason ?? 'Over is locked for predictions' });
      return;
    }

    try {
      const created = await PredictionModel.create({
        userId: req.user!.userId,
        matchId,
        innings,
        over,
        loopNumber: match.loopNumber,
        bucket,
      });

      res.status(201).json({
        prediction: {
          id: created._id.toString(),
          matchId: created.matchId,
          innings: created.innings,
          over: created.over,
          bucket: created.bucket,
          pointsAwarded: created.pointsAwarded,
          createdAt: created.createdAt,
        },
      });
    } catch (err: unknown) {
      const mongoErr = err as { code?: number };
      if (mongoErr?.code === 11000) {
        res.status(409).json({ error: 'Duplicate prediction for this over' });
        return;
      }
      throw err;
    }
  }
);

predictionsRouter.get('/:id/predictions/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const predictions = await PredictionModel.find({
    matchId,
    userId: req.user!.userId,
    loopNumber: match.loopNumber,
  })
    .sort({ innings: 1, over: 1 })
    .lean();

  res.json({ predictions });
});

predictionsRouter.get('/:id/leaderboard', async (req, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const leaderboard = await getLeaderboard(matchId);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ leaderboard });
});

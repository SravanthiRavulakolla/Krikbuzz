import { Router } from 'express';
import { z } from 'zod';
import { MatchModel } from '../db/models';
import { answerMatchQuestion } from '../services/askAgent';

export const askRouter = Router();

const askBodySchema = z.object({
  question: z.string().trim().min(1, 'Question is required').max(400),
});

askRouter.post('/:id/ask', async (req, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const parsed = askBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid question payload', details: parsed.error.flatten() });
    return;
  }

  const result = await answerMatchQuestion(matchId, parsed.data.question);
  res.json(result);
});

import { Router } from 'express';
import { z } from 'zod';
import { ChatMessageModel, MatchModel } from '../db/models';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { publishMatchEvent } from '../services/eventBus';
import { moderateChatMessage } from '../services/moderation';
import { checkSlidingWindowLimit } from '../services/rateLimit';

export const chatRouter = Router();

const chatBodySchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(300, 'Message too long'),
});

chatRouter.get('/:id/chat', async (req, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const messages = await ChatMessageModel.find({ matchId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.setHeader('Cache-Control', 'no-store');
  res.json({ messages: messages.reverse() });
});

chatRouter.post('/:id/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = await MatchModel.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat message', details: parsed.error.flatten() });
    return;
  }

  const userId = req.user!.userId;
  const rate = await checkSlidingWindowLimit({
    key: `chat:rl:${matchId}:${userId}`,
    limit: 5,
    windowMs: 10_000,
  });

  if (!rate.allowed) {
    res.status(429).json({ error: 'Rate limit exceeded: max 5 messages per 10 seconds' });
    return;
  }

  const mod = await moderateChatMessage(parsed.data.text);
  if (!mod.allowed) {
    res.status(422).json({
      error: mod.reason ?? 'Message blocked by moderation',
      layer: mod.layer,
    });
    return;
  }

  const saved = await ChatMessageModel.create({
    matchId,
    userId,
    userName: req.user!.name,
    text: parsed.data.text,
  });

  const payload = {
    id: saved._id.toString(),
    matchId: saved.matchId,
    userId: saved.userId.toString(),
    userName: saved.userName,
    text: saved.text,
    createdAt: saved.createdAt,
  };

  await publishMatchEvent({
    type: 'chat',
    matchId,
    message: payload,
  });

  res.status(201).json({ message: payload });
});

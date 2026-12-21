import { Router } from 'express';
import { z } from 'zod';
import { PushSubscriptionModel } from '../db/models';
import { getVapidPublicKey } from '../services/push';

export const pushRouter = Router();

pushRouter.get('/vapid-public-key', (_req, res) => {
  const publicKey = getVapidPublicKey();
  res.json({ publicKey, enabled: Boolean(publicKey) });
});

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

pushRouter.post('/subscribe', async (req, res) => {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid push subscription', details: parsed.error.flatten() });
    return;
  }

  await PushSubscriptionModel.findOneAndUpdate(
    { endpoint: parsed.data.endpoint },
    {
      $set: {
        endpoint: parsed.data.endpoint,
        keys: parsed.data.keys,
      },
    },
    { upsert: true }
  );

  res.status(201).json({ subscribed: true });
});

pushRouter.delete('/subscribe', async (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : null;
  if (endpoint) {
    await PushSubscriptionModel.deleteOne({ endpoint });
  }
  res.json({ unsubscribed: true });
});

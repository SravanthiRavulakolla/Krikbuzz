import webpush from 'web-push';
import { env } from '../config/env';
import { IBall, PushSubscriptionModel } from '../db/models';

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return false;
  }
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  vapidConfigured = true;
  return true;
}

export function getVapidPublicKey(): string | null {
  return env.VAPID_PUBLIC_KEY || null;
}

export async function sendWicketPushNotification(ball: IBall): Promise<void> {
  if (!ball.wicket || !ensureVapidConfigured()) return;

  const subs = await PushSubscriptionModel.find({}).lean();
  if (subs.length === 0) return;

  const payload = JSON.stringify({
    title: 'WICKET! Krikbuzz Live',
    body: `${ball.batter} is out (${ball.wicketType ?? 'out'}) — bowler ${ball.bowler} (${ball.over}.${ball.ballInOver})`,
    url: '/',
    seq: ball.seq,
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          payload
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await PushSubscriptionModel.deleteOne({ endpoint: sub.endpoint }).catch(() => {});
        }
      }
    })
  );
}

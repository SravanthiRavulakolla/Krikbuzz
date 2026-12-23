import Redis from 'ioredis';
import { env } from '../config/env';

let commandClient: Redis | null = null;
let subscriberClient: Redis | null = null;

function buildRedisClient(name: string): Redis {
  const isTls = env.REDIS_URL.startsWith('rediss://');
  const client = new Redis(env.REDIS_URL, {
    connectionName: `krikbuzz-${name}-${process.pid}`,
    tls: isTls ? {} : undefined,
    maxRetriesPerRequest: 3,
    enableReadyCheck: false,
    lazyConnect: false,
    retryStrategy(times) {
      return Math.min(times * 200, 3000);
    },
  });

  client.on('error', (err) => {
    if (env.NODE_ENV !== 'test') {
      console.error(`[Redis:${name}] error:`, err.message);
    }
  });

  return client;
}

export function redisKey(key: string): string {
  return `${env.REDIS_KEY_PREFIX}${key}`;
}

export function getRedis(): Redis {
  if (!commandClient) {
    commandClient = buildRedisClient('cmd');
  }
  return commandClient;
}

export function getRedisSubscriber(): Redis {
  if (!subscriberClient) {
    subscriberClient = buildRedisClient('sub');
  }
  return subscriberClient;
}

export async function closeRedis(): Promise<void> {
  const ops: Promise<unknown>[] = [];
  if (commandClient) {
    ops.push(commandClient.quit().catch(() => commandClient?.disconnect()));
    commandClient = null;
  }
  if (subscriberClient) {
    ops.push(subscriberClient.quit().catch(() => subscriberClient?.disconnect()));
    subscriberClient = null;
  }
  await Promise.all(ops);
}

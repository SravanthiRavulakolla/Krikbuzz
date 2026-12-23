import { getRedis, redisKey } from '../db/redis';

export function evaluateSlidingWindow(
  timestamps: number[],
  nowMs: number,
  windowMs: number,
  limit: number
): { allowed: boolean; remaining: number; activeTimestamps: number[] } {
  const cutoff = nowMs - windowMs;
  const active = timestamps.filter((ts) => ts > cutoff);
  if (active.length >= limit) {
    return { allowed: false, remaining: 0, activeTimestamps: active };
  }
  const next = [...active, nowMs];
  return { allowed: true, remaining: limit - next.length, activeTimestamps: next };
}

const localWindows = new Map<string, number[]>();

export async function checkSlidingWindowLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): Promise<{ allowed: boolean; remaining: number }> {
  const { limit, windowMs, nowMs = Date.now() } = params;
  const key = redisKey(params.key);

  try {
    const redis = getRedis();
    if (redis.status === 'ready') {
      const cutoff = nowMs - windowMs;
      const lua = `
        redis.call("zremrangebyscore", KEYS[1], 0, ARGV[1])
        local count = redis.call("zcard", KEYS[1])
        if count >= tonumber(ARGV[2]) then
          return {0, 0}
        end
        redis.call("zadd", KEYS[1], ARGV[3], ARGV[4])
        redis.call("pexpire", KEYS[1], ARGV[5])
        return {1, tonumber(ARGV[2]) - count - 1}
      `;
      const member = `${nowMs}-${Math.random().toString(36).slice(2, 8)}`;
      const res = (await redis.eval(
        lua,
        1,
        key,
        cutoff,
        limit,
        nowMs,
        member,
        windowMs
      )) as [number, number];
      return { allowed: res[0] === 1, remaining: res[1] };
    }
  } catch {
    // Fallback to in-memory sliding window if Redis is unavailable
  }

  const prev = localWindows.get(key) ?? [];
  const res = evaluateSlidingWindow(prev, nowMs, windowMs, limit);
  localWindows.set(key, res.activeTimestamps);
  return { allowed: res.allowed, remaining: res.remaining };
}

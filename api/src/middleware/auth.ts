import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { UserRole } from '../db/models';
import { getRedis, redisKey } from '../db/redis';

export interface AuthPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string): AuthPayload {
  return jwt.verify(token, env.JWT_SECRET) as AuthPayload;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    req.user = verifyAuthToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

// Fallback in-memory login limiter for environments where Redis isn't connected yet
const localLoginAttempts = new Map<string, number[]>();

export async function loginRateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const key = redisKey(`ratelimit:login:${req.ip || 'unknown'}`);
  const now = Date.now();
  const windowMs = 60_000;
  const maxAttempts = 20;

  try {
    const redis = getRedis();
    if (redis.status === 'ready') {
      const pipeline = redis.pipeline();
      pipeline.zremrangebyscore(key, 0, now - windowMs);
      pipeline.zcard(key);
      pipeline.zadd(key, now, `${now}-${Math.random()}`);
      pipeline.pexpire(key, windowMs);
      const results = await pipeline.exec();
      const count = Number(results?.[1]?.[1] ?? 0);
      if (count >= maxAttempts) {
        res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
        return;
      }
      next();
      return;
    }
  } catch {
    // Fall through to local memory limiter if Redis is temporarily unavailable
  }

  const list = (localLoginAttempts.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= maxAttempts) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
    return;
  }
  list.push(now);
  localLoginAttempts.set(key, list);
  next();
}

import compression from 'compression';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { env } from './config/env';
import { askRouter } from './routes/ask';
import { authRouter } from './routes/auth';
import { chatRouter } from './routes/chat';
import { healthRouter } from './routes/health';
import { matchesRouter } from './routes/matches';
import { predictionsRouter } from './routes/predictions';
import { pushRouter } from './routes/push';
import { statusRouter } from './routes/status';
import { commentaryQueue } from './services/commentary';
import { generateInningsSummary } from './services/inningsSummary';
import { scoreOverPredictions } from './services/predictions';
import { sendWicketPushNotification } from './services/push';
import { createFrontendProxyHandler } from './services/frontendProxy';
import { setSimulatorHooks } from './services/simulator';

export function createApp() {
  setSimulatorHooks({
    onOverEnd: scoreOverPredictions,
    onInningsEnd: async (params) => {
      await generateInningsSummary(params);
    },
    onBallCreated: (ball) => commentaryQueue.enqueue(ball),
    onWicket: sendWicketPushNotification,
  });

  const app = express();
  app.use(compression());

  const normalizeOrigin = (value: string) => value.trim().replace(/\/+$/, '');
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  const isOriginAllowed = (origin: string): boolean => {
    const normalized = normalizeOrigin(origin);
    return allowedOrigins.some((pattern) => {
      if (pattern === '*' || pattern === normalized) return true;
      if (pattern.includes('*.')) {
        const escaped = pattern
          .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
          .replace('\\*', '[^.]+');
        return new RegExp(`^${escaped}$`, 'i').test(normalized);
      }
      return false;
    });
  };

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use('/api', healthRouter);
  app.use('/api', statusRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches', predictionsRouter);
  app.use('/api/matches', chatRouter);
  app.use('/api/matches', askRouter);

  // Single-origin support: when FRONTEND_URL is set (e.g. Render serving Vercel UI),
  // proxy all non-/api, non-/ws GET/HEAD requests to the Next.js frontend.
  const frontendUrl = env.FRONTEND_URL.trim().replace(/\/+$/, '');
  if (frontendUrl) {
    const proxyHandler = createFrontendProxyHandler(frontendUrl);
    app.get(/^(?!\/api(?:\/|$)|\/ws(?:\/|$)).*/, proxyHandler);
    app.head(/^(?!\/api(?:\/|$)|\/ws(?:\/|$)).*/, proxyHandler);
  } else {
    app.get('/', (_req, res) => {
      res.json({
        service: 'krikbuzz-api',
        health: '/api/health',
        status: '/api/status',
        ws: '/ws',
      });
    });
  }

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

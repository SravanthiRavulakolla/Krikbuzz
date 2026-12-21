import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { connectMongo, disconnectMongo } from './db/connection';
import { closeRedis, getRedis } from './db/redis';
import { ensureSeedData } from './db/seed';
import { demoSimulator } from './services/simulator';
import { wsHub } from './services/wsHub';

async function bootstrap() {
  await connectMongo();
  await ensureSeedData();

  // Touch Redis early so connections warm up
  getRedis();

  const app = createApp();
  const server = http.createServer(app);
  wsHub.attach(server);

  server.listen(env.PORT, () => {
    console.log(`[Krikbuzz API] listening on http://localhost:${env.PORT}`);
    demoSimulator.start();
  });

  const shutdown = async () => {
    console.log('[Krikbuzz API] shutting down...');
    demoSimulator.stop();
    await wsHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedis();
    await disconnectMongo();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[Krikbuzz API] fatal boot error:', err);
  process.exit(1);
});

import { spawn } from 'child_process';
import path from 'path';
import dotenv from 'dotenv';
import RedisMemoryServer from 'redis-memory-server';
import { assertSafeTestTargets } from '../tests/testSafety';

process.env.NODE_ENV = 'test';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  assertSafeTestTargets({
    mongoUri: process.env.MONGODB_URI,
    redisUrl: 'redis://127.0.0.1:6379',
    allowRemoteTest: process.env.ALLOW_REMOTE_TEST,
  });
  const redisServer = await RedisMemoryServer.create({ instance: { ip: '127.0.0.1' } });

  try {
	const redisUrl = `redis://${await redisServer.getHost()}:${await redisServer.getPort()}`;
	assertSafeTestTargets({
	  mongoUri: process.env.MONGODB_URI,
	  redisUrl,
	  allowRemoteTest: process.env.ALLOW_REMOTE_TEST,
	});

	console.log(`Using isolated Redis at ${redisUrl}.`);
	console.log(`MongoDB test database: ${(process.env.MONGODB_DB_NAME || 'krikbuzz')}_test.`);

	const vitestArgs = args.includes('--watch') ? args : ['run', ...args];
	const child = spawn(
	  process.execPath,
	  [path.resolve(__dirname, '../node_modules/vitest/vitest.mjs'), ...vitestArgs],
	  {
		cwd: path.resolve(__dirname, '..'),
		stdio: 'inherit',
		env: { ...process.env, NODE_ENV: 'test', REDIS_URL: redisUrl },
	  }
	);

	const exitCode = await new Promise<number>((resolve, reject) => {
	  child.once('error', reject);
	  child.once('exit', (code) => resolve(code ?? 1));
	});
	process.exitCode = exitCode;
  } finally {
	await redisServer.stop();
  }
}

run().catch((error: unknown) => {
  console.error('Unable to run isolated API tests:', error);
  process.exitCode = 1;
});

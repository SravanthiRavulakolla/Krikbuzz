import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import dotenv from 'dotenv';
import RedisMemoryServer from 'redis-memory-server';
import { assertSafeTestTargets } from '../tests/testSafety';

process.env.NODE_ENV = 'test';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function waitForExit(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
	child.once('error', reject);
	child.once('exit', (code) => resolve(code ?? 1));
  });
}

async function waitForApi(child: ChildProcess, url: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
	if (child.exitCode !== null) {
	  throw new Error(`Test API exited before becoming healthy (exit ${child.exitCode}).`);
	}
	try {
	  const response = await fetch(url);
	  if (response.ok) return;
	} catch {
	  await new Promise((resolve) => setTimeout(resolve, 250));
	}
  }
  throw new Error('Timed out waiting for the test API health endpoint.');
}

async function stopChild(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || !child.pid) return;
  const exited = waitForExit(child);
  child.kill('SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  if (child.exitCode === null) child.kill();
}

async function getAvailablePort(requestedPort?: number): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort ?? 0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Could not determine an available local API port.');
  }
  const { port } = address;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

function istDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Kolkata',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
  }).format(new Date());
}

async function run(): Promise<void> {
  assertSafeTestTargets({
	mongoUri: process.env.MONGODB_URI,
	redisUrl: 'redis://127.0.0.1:6379',
	allowRemoteTest: process.env.ALLOW_REMOTE_TEST,
  });

  const redisServer = await RedisMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  let api: ChildProcess | undefined;
  let loadOutput = '';
  let loadExitCode = 1;
  const requestedPort = process.env.LOAD_TEST_PORT
    ? Number(process.env.LOAD_TEST_PORT)
    : undefined;
  const port = await getAvailablePort(requestedPort);
  const apiUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  try {
	const redisUrl = `redis://${await redisServer.getHost()}:${await redisServer.getPort()}`;
	const childEnv = {
	  ...process.env,
	  NODE_ENV: 'test',
	  PORT: String(port),
	  REDIS_URL: redisUrl,
	  SIMULATOR_ENABLED: 'false',
	};

	console.log(`Starting test API with isolated Redis at ${redisUrl}.`);
	console.log(`MongoDB test database: ${(process.env.MONGODB_DB_NAME || 'krikbuzz')}_test.`);
	console.log('Simulator: disabled.');

	api = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
	  cwd: path.resolve(__dirname, '..'),
	  stdio: 'inherit',
	  env: childEnv,
	});
	await waitForApi(api, `${apiUrl}/api/health`);

	const loadTestPath = path.resolve(__dirname, '../../scripts/load-test.ts');
	const tsxCliPath = path.resolve(__dirname, '../node_modules/tsx/dist/cli.mjs');
	console.log(`Running: node ${tsxCliPath} ${loadTestPath}`);
	const loadTest = spawn(process.execPath, [tsxCliPath, loadTestPath], {
	  cwd: path.resolve(__dirname, '../..'),
	  stdio: ['inherit', 'pipe', 'pipe'],
	  env: {
		...childEnv,
		LOAD_TEST_API_URL: apiUrl,
		LOAD_TEST_WS_URL: wsUrl,
	  },
	});

	loadTest.stdout?.on('data', (chunk: Buffer) => {
	  const text = chunk.toString();
	  loadOutput += text;
	  process.stdout.write(text);
	});
	loadTest.stderr?.on('data', (chunk: Buffer) => {
	  const text = chunk.toString();
	  loadOutput += text;
	  process.stderr.write(text);
	});
	loadExitCode = await waitForExit(loadTest);
  } finally {
	await stopChild(api);
	await redisServer.stop();

	const reportPath = path.resolve(
	  __dirname,
	  `../../docs/load-test-${istDate()}.txt`
	);
	fs.mkdirSync(path.dirname(reportPath), { recursive: true });
	const report = [
	  `Load test date (IST): ${istDate()}`,
	  'Environment: NODE_ENV=test; MongoDB test database uses the _test suffix; disposable loopback Redis; simulator disabled.',
	  'Command: ALLOW_REMOTE_TEST=1 npm --prefix api run load-test',
	  `API URL: ${apiUrl}; WebSocket URL: ${wsUrl}`,
	  '',
	  loadOutput.trimEnd(),
	  '',
	  `Exit code: ${loadExitCode}`,
	  '',
	].join('\n');
	fs.writeFileSync(reportPath, report, { encoding: 'utf8' });
	console.log(`Saved exact load-test output to ${reportPath}.`);
  }

  process.exitCode = loadExitCode;
}

run().catch((error: unknown) => {
  console.error('Unable to run isolated load test:', error);
  process.exitCode = 1;
});

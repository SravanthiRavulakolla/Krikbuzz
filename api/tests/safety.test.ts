import { describe, expect, it } from 'vitest';
import { redisKey } from '../src/db/redis';
import { assertSafeTestTargets } from './testSafety';

describe('test environment isolation', () => {
  it('prefixes simulator, login rate-limit, and chat rate-limit Redis keys in test mode', () => {
	expect(redisKey('sim:lock:demo')).toBe('test:sim:lock:demo');
	expect(redisKey('ratelimit:login:127.0.0.1')).toBe('test:ratelimit:login:127.0.0.1');
	expect(redisKey('chat:rl:demo:user')).toBe('test:chat:rl:demo:user');
  });

  it('allows local MongoDB and Redis targets without an override', () => {
	expect(() =>
	  assertSafeTestTargets({
		mongoUri: 'mongodb://localhost:27017/krikbuzz',
		redisUrl: 'redis://127.0.0.1:6379',
		allowRemoteTest: undefined,
	  })
	).not.toThrow();
  });

  it('refuses remote targets without an explicit override', () => {
	expect(() =>
	  assertSafeTestTargets({
		mongoUri: 'mongodb+srv://cluster.example.mongodb.net',
		redisUrl: 'rediss://example.upstash.io:6379',
		allowRemoteTest: undefined,
	  })
	).toThrow(/Refusing to run API tests against remote/);
  });

  it('refuses MongoDB URIs that mix local and remote hosts', () => {
	expect(() =>
	  assertSafeTestTargets({
		mongoUri: 'mongodb://localhost:27017,cluster.example.mongodb.net/krikbuzz',
		redisUrl: 'redis://localhost:6379',
		allowRemoteTest: undefined,
	  })
	).toThrow(/Refusing to run API tests against remote/);
  });

  it('allows explicitly opted-in remote test targets', () => {
	expect(() =>
	  assertSafeTestTargets({
		mongoUri: 'mongodb+srv://test.example.mongodb.net',
		redisUrl: 'rediss://test.example.upstash.io:6379',
		allowRemoteTest: '1',
	  })
	).not.toThrow();
  });
});

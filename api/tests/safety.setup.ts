import path from 'path';
import dotenv from 'dotenv';
import { assertSafeTestTargets } from './testSafety';

process.env.NODE_ENV = 'test';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

assertSafeTestTargets({
  mongoUri: process.env.MONGODB_URI,
  redisUrl: process.env.REDIS_URL,
  allowRemoteTest: process.env.ALLOW_REMOTE_TEST,
});

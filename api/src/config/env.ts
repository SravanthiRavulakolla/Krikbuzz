import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load root .env if present, then api/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const boolFromEnv = (defaultVal: boolean) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined) return defaultVal;
      if (typeof val === 'boolean') return val;
      return val.toLowerCase() === 'true' || val === '1';
    });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  FRONTEND_URL: z.string().optional().default(''),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().default('krikbuzz'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_EMAIL: z.string().email().default('admin@krikbuzz.live'),
  ADMIN_PASSWORD: z.string().min(8).default('KrikbuzzAdmin!2026'),
  ADMIN_NAME: z.string().default('Krikbuzz Admin'),
  DEMO_FAN_EMAIL: z.string().email().default('fan@krikbuzz.live'),
  DEMO_FAN_PASSWORD: z.string().min(6).default('DemoFan!2026'),
  DEMO_FAN_NAME: z.string().default('Cricket Fan'),
  LLM_PROVIDER: z.enum(['gemini', 'groq', 'mock']).default('gemini'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('llama-3.1-8b-instant'),
  SIMULATOR_ENABLED: boolFromEnv(true),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(500).max(10000).default(2500),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.live'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

const raw = parsed.data;

export const env = {
  ...raw,
  // Isolate test database automatically so test runs never overwrite live/dev data
  EFFECTIVE_DB_NAME:
    raw.NODE_ENV === 'test' ? `${raw.MONGODB_DB_NAME}_test` : raw.MONGODB_DB_NAME,
  REDIS_KEY_PREFIX: raw.NODE_ENV === 'test' ? 'test:' : '',
  EFFECTIVE_SIMULATOR_ENABLED:
    raw.NODE_ENV === 'test' ? false : raw.SIMULATOR_ENABLED,
  EFFECTIVE_LLM_PROVIDER:
    raw.NODE_ENV === 'test' && !process.env.FORCE_REAL_LLM ? 'mock' : raw.LLM_PROVIDER,
};

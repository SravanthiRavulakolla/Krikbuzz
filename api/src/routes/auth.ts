import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { UserModel } from '../db/models';
import { loginRateLimit, signAuthToken } from '../middleware/auth';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(6).max(128),
  name: z.string().min(1).max(100),
});

const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
});

authRouter.post('/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const name = parsed.data.name.trim();

  const existing = await UserModel.findOne({ email }).lean();
  if (existing) {
    res.status(409).json({ error: 'Email already registered' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  // Security rule (M1): role is NEVER taken from request body; always 'fan'
  const user = await UserModel.create({
    email,
    passwordHash,
    name,
    role: 'fan',
  });

  const payload = {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
  };
  const token = signAuthToken(payload);

  res.status(201).json({
    token,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    },
  });
});

authRouter.post('/login', loginRateLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const user = await UserModel.findOne({ email });
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const payload = {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
  };
  const token = signAuthToken(payload);

  res.json({
    token,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    },
  });
});

// Quick demo fan login for judges and first-time visitors (role strictly 'fan')
authRouter.post('/demo', async (_req, res) => {
  const email = env.DEMO_FAN_EMAIL.toLowerCase().trim();
  let user = await UserModel.findOne({ email });
  if (!user) {
    const passwordHash = await bcrypt.hash(env.DEMO_FAN_PASSWORD, 10);
    user = await UserModel.create({
      email,
      passwordHash,
      name: env.DEMO_FAN_NAME,
      role: 'fan',
    });
  }

  const token = signAuthToken({
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: 'fan',
  });

  res.json({
    token,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: 'fan',
    },
  });
});

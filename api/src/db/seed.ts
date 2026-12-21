import bcrypt from 'bcrypt';
import { env } from '../config/env';
import { CounterModel, MatchModel, UserModel } from './models';

export async function ensureSeedData(): Promise<void> {
  // Ensure admin account exists from env
  const existingAdmin = await UserModel.findOne({ email: env.ADMIN_EMAIL.toLowerCase() });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 10);
    await UserModel.create({
      email: env.ADMIN_EMAIL.toLowerCase(),
      passwordHash,
      name: env.ADMIN_NAME,
      role: 'admin',
    });
  } else if (existingAdmin.role !== 'admin') {
    existingAdmin.role = 'admin';
    await existingAdmin.save();
  }

  // Ensure demo fan account exists for quick demo login
  const existingDemoFan = await UserModel.findOne({ email: env.DEMO_FAN_EMAIL.toLowerCase() });
  if (!existingDemoFan) {
    const passwordHash = await bcrypt.hash(env.DEMO_FAN_PASSWORD, 10);
    await UserModel.create({
      email: env.DEMO_FAN_EMAIL.toLowerCase(),
      passwordHash,
      name: env.DEMO_FAN_NAME,
      role: 'fan',
    });
  }

  // Ensure always-live demo match exists
  const existingDemoMatch = await MatchModel.findById('demo');
  if (!existingDemoMatch) {
    await MatchModel.create({
      _id: 'demo',
      title: 'India vs Australia — T20 Live Demo',
      teamA: 'IND',
      teamB: 'AUS',
      oversLimit: 20,
      status: 'live',
      currentInnings: 1,
      loopNumber: 1,
      targetRuns: null,
      lastSeq: 0,
    });
    await CounterModel.findOneAndUpdate(
      { _id: 'demo' },
      { $setOnInsert: { seq: 0 } },
      { upsert: true }
    );
  }
}

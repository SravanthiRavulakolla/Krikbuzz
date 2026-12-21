import mongoose from 'mongoose';
import { env } from '../config/env';
import { BallModel } from './models';

let connected = false;

export async function connectMongo(): Promise<typeof mongoose> {
  if (connected && mongoose.connection.readyState === 1) {
    return mongoose;
  }
  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.EFFECTIVE_DB_NAME,
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });
  await ensureBallIndexes();
  connected = true;
  return mongoose;
}

export async function ensureBallIndexes(): Promise<boolean> {
  await BallModel.createIndexes();
  const indexes = await BallModel.collection.indexes();
  return indexes.some(
    (idx) => idx.key && idx.key.matchId === 1 && idx.key.seq === 1
  );
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connected = false;
}

import mongoose from 'mongoose';
import { env } from '../config/env';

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
  connected = true;
  return mongoose;
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connected = false;
}

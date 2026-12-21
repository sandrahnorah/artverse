import mongoose from 'mongoose';
import { config } from './env.js';

export async function connectDatabase() {
  mongoose.set('strictQuery', true);

  await mongoose.connect(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000
  });

  console.log('[ARTVERSE] MongoDB connected');
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

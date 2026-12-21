import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  MONGODB_URI: z.string().min(1),
  CLIENT_ORIGINS: z.string().default('http://localhost:5001'),
  SESSION_SECRET: z.string().min(32)
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('ARTVERSE CONFIGURATION ERROR:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;

if (
  env.NODE_ENV === 'production' &&
  (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32)
) {
  throw new Error('Production SESSION_SECRET must be at least 32 characters.');
}

export const config = Object.freeze({
  ...env,
  CLIENT_ORIGINS: env.CLIENT_ORIGINS
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)
});
